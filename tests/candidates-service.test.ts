import { eq, sql } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { candidates, events, titleChoices, votes } from "@/db/schema";
import { AuthError } from "@/lib/auth/admin-guard";
import { MAX_CANDIDATE_PHOTO_BYTES } from "@/lib/candidates/photo";
import {
  CandidateError,
  createCandidate,
  deleteCandidate,
  listCandidates,
  updateCandidate,
} from "@/lib/candidates/service";
import { getEventResults } from "@/lib/events/results";
import {
  createEvent,
  deleteEvent,
  getEventById,
  listEvents,
  toggleEventVoting,
} from "@/lib/events/service";
import { createTitle } from "@/lib/titles/service";
import { submitVote } from "@/lib/votes/service";
import {
  adminSession,
  createFakeStorage,
  createTestContext,
  type FakeStorage,
  nonAdminSession,
  type TestContext,
} from "./harness";

const FIXED_NOW = new Date("2026-12-01T12:00:00.000Z");

function makeJpeg(totalBytes = 16): Uint8Array {
  const bytes = new Uint8Array(totalBytes);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  bytes[3] = 0xe0;
  return bytes;
}

function makePng(totalBytes = 16): Uint8Array {
  const bytes = new Uint8Array(totalBytes);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  return bytes;
}

function makeWebp(totalBytes = 16): Uint8Array {
  const bytes = new Uint8Array(totalBytes);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  return bytes;
}

describe("candidates service", () => {
  let ctx: TestContext;
  let storage: FakeStorage;

  beforeAll(async () => {
    ctx = await createTestContext({
      schemaName: "test_candidates",
      session: adminSession(),
      now: FIXED_NOW,
    });
  });

  beforeEach(async () => {
    await ctx.db.execute(sql`TRUNCATE TABLE events CASCADE`);
    storage = createFakeStorage();
  });

  afterAll(async () => {
    await ctx?.close();
  });

  function deps(overrides: { session?: typeof ctx.session; now?: Date } = {}) {
    return {
      db: ctx.db,
      storage,
      session:
        "session" in overrides ? (overrides.session ?? null) : adminSession(),
      now: overrides.now ?? FIXED_NOW,
    };
  }

  it("rejects unauthenticated and non-admin callers on every Candidate operation", async () => {
    const event = await createEvent(deps(), { name: "2026 Welcome" });
    const fakeCandidateId = "00000000-0000-4000-8000-000000000099";

    for (const [session, expectedCode, expectedStatus] of [
      [null, "UNAUTHORIZED", 401] as const,
      [nonAdminSession(), "FORBIDDEN", 403] as const,
    ]) {
      const callerDeps = deps({ session });

      for (const call of [
        () => listCandidates(callerDeps, { eventId: event.id }),
        () =>
          createCandidate(callerDeps, {
            eventId: event.id,
            name: "Alice",
            rollNo: "CS-01",
            gender: "female",
            photo: { body: makeJpeg(), contentType: "image/jpeg" },
          }),
        () =>
          updateCandidate(callerDeps, {
            eventId: event.id,
            id: fakeCandidateId,
            name: "Alice Updated",
          }),
        () =>
          deleteCandidate(callerDeps, {
            eventId: event.id,
            id: fakeCandidateId,
          }),
      ]) {
        await expect(call()).rejects.toMatchObject({
          name: AuthError.name,
          code: expectedCode,
          status: expectedStatus,
        });
      }
    }

    expect(storage.putCalls).toHaveLength(0);
    expect(storage.deleteCalls).toHaveLength(0);
  });

  it("validates photo MIME type, content signature, and 5 MB size limit before persisting or uploading", async () => {
    const event = await createEvent(deps(), { name: "2026 Welcome" });

    // Reject unsupported MIME type
    await expect(
      createCandidate(deps(), {
        eventId: event.id,
        name: "Alice",
        rollNo: "CS-01",
        gender: "female",
        photo: {
          body: new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]),
          contentType: "image/gif",
        },
      }),
    ).rejects.toMatchObject({
      name: CandidateError.name,
      code: "VALIDATION_ERROR",
      status: 400,
    });

    // Reject empty photo
    await expect(
      createCandidate(deps(), {
        eventId: event.id,
        name: "Alice",
        rollNo: "CS-01",
        gender: "female",
        photo: { body: new Uint8Array(0), contentType: "image/png" },
      }),
    ).rejects.toMatchObject({
      name: CandidateError.name,
      code: "VALIDATION_ERROR",
      status: 400,
    });

    // Reject oversized photo (> 5 MB)
    await expect(
      createCandidate(deps(), {
        eventId: event.id,
        name: "Alice",
        rollNo: "CS-01",
        gender: "female",
        photo: {
          body: makeJpeg(MAX_CANDIDATE_PHOTO_BYTES + 1),
          contentType: "image/jpeg",
        },
      }),
    ).rejects.toMatchObject({
      name: CandidateError.name,
      code: "VALIDATION_ERROR",
      status: 400,
      message: expect.stringMatching(/5\s*MB/i),
    });

    // Reject spoofed content signature (PNG bytes labeled as JPEG)
    await expect(
      createCandidate(deps(), {
        eventId: event.id,
        name: "Alice",
        rollNo: "CS-01",
        gender: "female",
        photo: { body: makePng(), contentType: "image/jpeg" },
      }),
    ).rejects.toMatchObject({
      name: CandidateError.name,
      code: "VALIDATION_ERROR",
      status: 400,
    });

    // Reject text payload labeled as WebP
    await expect(
      createCandidate(deps(), {
        eventId: event.id,
        name: "Alice",
        rollNo: "CS-01",
        gender: "female",
        photo: {
          body: new TextEncoder().encode("not an image file at all"),
          contentType: "image/webp",
        },
      }),
    ).rejects.toMatchObject({
      name: CandidateError.name,
      code: "VALIDATION_ERROR",
      status: 400,
    });

    expect(storage.putCalls).toHaveLength(0);
    expect(await listCandidates(deps(), { eventId: event.id })).toHaveLength(0);

    // Accept JPEG (exact 5 MB), PNG, and WebP
    const jpegCandidate = await createCandidate(deps(), {
      eventId: event.id,
      name: "Alice",
      rollNo: "CS-01",
      gender: "female",
      photo: {
        body: makeJpeg(MAX_CANDIDATE_PHOTO_BYTES),
        contentType: "IMAGE/JPEG; charset=binary",
      },
    });
    const pngCandidate = await createCandidate(deps(), {
      eventId: event.id,
      name: "Bob",
      rollNo: "CS-02",
      gender: "male",
      photo: { body: makePng(), contentType: "image/png" },
    });
    const webpCandidate = await createCandidate(deps(), {
      eventId: event.id,
      name: "Carol",
      rollNo: "CS-03",
      gender: "female",
      photo: { body: makeWebp(), contentType: "image/webp" },
    });

    expect(jpegCandidate.photoKey).toMatch(/\.jpg$/);
    expect(pngCandidate.photoKey).toMatch(/\.png$/);
    expect(webpCandidate.photoKey).toMatch(/\.webp$/);
    expect(storage.objects.size).toBe(3);

    // Invalid replacement photo on update rejects without touching existing stored photo
    await expect(
      updateCandidate(deps(), {
        eventId: event.id,
        id: pngCandidate.id,
        photo: { body: makePng(), contentType: "image/jpeg" },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    expect(storage.putCalls).toHaveLength(3);
    expect(storage.deleteCalls).toHaveLength(0);
    expect(storage.objects.has(pngCandidate.photoKey)).toBe(true);
  });

  it("enforces required fields, binary gender, and case-insensitive unique rollNo per Event", async () => {
    const event = await createEvent(deps(), { name: "2026 Welcome" });
    const otherEvent = await createEvent(deps(), { name: "2027 Welcome" });

    // Blank name, blank rollNo, invalid gender
    for (const badInput of [
      {
        name: "   ",
        rollNo: "CS-01",
        gender: "male",
      },
      {
        name: "Bob",
        rollNo: "   ",
        gender: "male",
      },
      {
        name: "Bob",
        rollNo: "CS-01",
        gender: "non-binary",
      },
    ]) {
      await expect(
        createCandidate(deps(), {
          eventId: event.id,
          ...badInput,
          photo: { body: makeJpeg(), contentType: "image/jpeg" },
        }),
      ).rejects.toMatchObject({
        name: CandidateError.name,
        code: "VALIDATION_ERROR",
        status: 400,
      });
    }
    expect(storage.putCalls).toHaveLength(0);

    const alice = await createCandidate(deps(), {
      eventId: event.id,
      name: "  Alice  ",
      rollNo: "  CS-01  ",
      gender: "female",
      photo: { body: makePng(), contentType: "image/png" },
    });
    const bob = await createCandidate(deps(), {
      eventId: event.id,
      name: "Bob",
      rollNo: "CS-02",
      gender: "male",
      photo: { body: makeJpeg(), contentType: "image/jpeg" },
    });
    expect(alice).toMatchObject({
      eventId: event.id,
      name: "Alice",
      rollNo: "CS-01",
      gender: "female",
    });

    // Same rollNo in another Event is allowed
    const otherAlice = await createCandidate(deps(), {
      eventId: otherEvent.id,
      name: "Alice Other",
      rollNo: "cs-01",
      gender: "female",
      photo: { body: makeWebp(), contentType: "image/webp" },
    });
    expect(otherAlice.eventId).toBe(otherEvent.id);

    // Duplicate case-insensitive rollNo in same Event is rejected without uploading
    const putsBeforeDup = storage.putCalls.length;
    await expect(
      createCandidate(deps(), {
        eventId: event.id,
        name: "Duplicate Alice",
        rollNo: "cs-01",
        gender: "female",
        photo: { body: makeJpeg(), contentType: "image/jpeg" },
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_ROLL_NO", status: 409 });
    expect(storage.putCalls).toHaveLength(putsBeforeDup);

    // Direct DB unique index also rejects case-insensitive duplicate rollNo
    await expect(
      ctx.db.execute(
        sql`INSERT INTO candidates (event_id, name, roll_no, gender, photo_key, photo_url) VALUES (${event.id}, 'Direct', 'Cs-01', 'male', 'k', 'https://example.com/k')`,
      ),
    ).rejects.toThrow();

    // Renaming rollNo to another candidate's rollNo (case-insensitive) is rejected
    await expect(
      updateCandidate(deps(), {
        eventId: event.id,
        id: bob.id,
        rollNo: "CS-01",
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_ROLL_NO", status: 409 });

    // Cross-event update/delete rejected as NOT_FOUND
    await expect(
      updateCandidate(deps(), {
        eventId: otherEvent.id,
        id: alice.id,
        name: "Wrong Event",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    await expect(
      deleteCandidate(deps(), { eventId: otherEvent.id, id: alice.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
  });

  it("cleans up stored photos on replace, Candidate delete, and Event delete (best-effort on failure)", async () => {
    const event = await createEvent(deps(), { name: "2026 Welcome" });
    const otherEvent = await createEvent(deps(), { name: "2027 Welcome" });

    const alice = await createCandidate(deps(), {
      eventId: event.id,
      name: "Alice",
      rollNo: "CS-01",
      gender: "female",
      photo: { body: makePng(), contentType: "image/png" },
    });
    const bob = await createCandidate(deps(), {
      eventId: event.id,
      name: "Bob",
      rollNo: "CS-02",
      gender: "male",
      photo: { body: makeJpeg(), contentType: "image/jpeg" },
    });
    const carol = await createCandidate(deps(), {
      eventId: event.id,
      name: "Carol",
      rollNo: "CS-03",
      gender: "female",
      photo: { body: makeWebp(), contentType: "image/webp" },
    });
    const dave = await createCandidate(deps(), {
      eventId: otherEvent.id,
      name: "Dave",
      rollNo: "CS-01",
      gender: "male",
      photo: { body: makeJpeg(), contentType: "image/jpeg" },
    });

    // Event summaries reflect accurate candidateCount
    const eventSummary = await getEventById(deps(), { id: event.id });
    expect(eventSummary.candidateCount).toBe(3);
    const listedEvents = await listEvents(deps());
    expect(
      listedEvents.find((item) => item.id === event.id)?.candidateCount,
    ).toBe(3);
    expect(
      listedEvents.find((item) => item.id === otherEvent.id)?.candidateCount,
    ).toBe(1);

    // Updating metadata only preserves existing photo without extra upload or delete
    const renamedAlice = await updateCandidate(deps(), {
      eventId: event.id,
      id: alice.id,
      name: "Alice M.",
      rollNo: "cs-01",
      gender: "female",
    });
    expect(renamedAlice).toMatchObject({
      name: "Alice M.",
      rollNo: "cs-01",
      photoKey: alice.photoKey,
      photoUrl: alice.photoUrl,
    });
    expect(storage.putCalls).toHaveLength(4);
    expect(storage.deleteCalls).toHaveLength(0);

    // Replacing photo uploads new object and deletes previous key
    const replacedAlice = await updateCandidate(deps(), {
      eventId: event.id,
      id: alice.id,
      photo: { body: makeJpeg(), contentType: "image/jpeg" },
    });
    expect(replacedAlice.photoKey).not.toBe(alice.photoKey);
    expect(storage.objects.has(alice.photoKey)).toBe(false);
    expect(storage.objects.has(replacedAlice.photoKey)).toBe(true);
    expect(storage.deleteCalls).toEqual([alice.photoKey]);

    // Deleting a single Candidate removes its row and stored photo
    expect(
      await deleteCandidate(deps(), { eventId: event.id, id: bob.id }),
    ).toEqual({ deletedId: bob.id });
    expect(storage.objects.has(bob.photoKey)).toBe(false);
    expect(storage.deleteCalls).toEqual([alice.photoKey, bob.photoKey]);

    // Deleting an Event cascades DB rows and deletes all remaining Candidates' photos
    // Even if one storage delete fails, DB delete still succeeds and logs error
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const originalDelete = storage.delete.bind(storage);
    storage.delete = async (key: string) => {
      if (key === carol.photoKey) {
        storage.deleteCalls.push(key);
        throw new Error("Simulated S3 transient failure");
      }
      return originalDelete(key);
    };

    try {
      await deleteEvent(deps(), { id: event.id });
    } finally {
      storage.delete = originalDelete;
    }

    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    consoleErrorSpy.mockRestore();

    expect(storage.deleteCalls).toContain(replacedAlice.photoKey);
    expect(storage.deleteCalls).toContain(carol.photoKey);
    expect(storage.objects.has(replacedAlice.photoKey)).toBe(false);
    // Unrelated event's candidate and photo remain intact
    expect(storage.objects.has(dave.photoKey)).toBe(true);

    const remainingRows = await ctx.db
      .select()
      .from(candidates)
      .where(eq(candidates.eventId, event.id));
    expect(remainingRows).toHaveLength(0);
  });

  it("locks Candidate mutations only while voting is open (manual or scheduled) and allows pause-to-edit when draft, scheduled, or closed with Votes", async () => {
    const scheduledEvent = await createEvent(deps(), {
      name: "Scheduled Event",
      startsAt: new Date("2026-12-05T10:00:00.000Z"),
      endsAt: new Date("2026-12-05T12:00:00.000Z"),
    });
    const alice = await createCandidate(deps(), {
      eventId: scheduledEvent.id,
      name: "Alice",
      rollNo: "CS-01",
      gender: "female",
      photo: { body: makeJpeg(), contentType: "image/jpeg" },
    });

    const putsBeforeLock = storage.putCalls.length;
    const deletesBeforeLock = storage.deleteCalls.length;

    const duringWindowDeps = deps({
      now: new Date("2026-12-05T10:00:00.000Z"),
    });
    for (const call of [
      () =>
        createCandidate(duringWindowDeps, {
          eventId: scheduledEvent.id,
          name: "Bob",
          rollNo: "CS-02",
          gender: "male",
          photo: { body: makePng(), contentType: "image/png" },
        }),
      () =>
        updateCandidate(duringWindowDeps, {
          eventId: scheduledEvent.id,
          id: alice.id,
          name: "Alice Edited",
          photo: { body: makeWebp(), contentType: "image/webp" },
        }),
      () =>
        deleteCandidate(duringWindowDeps, {
          eventId: scheduledEvent.id,
          id: alice.id,
        }),
    ]) {
      await expect(call()).rejects.toMatchObject({
        code: "ROSTER_LOCKED",
        status: 409,
        message: expect.stringMatching(/currently open/i),
      });
    }

    expect(storage.putCalls).toHaveLength(putsBeforeLock);
    expect(storage.deleteCalls).toHaveLength(deletesBeforeLock);

    // After endsAt passes, status is closed so mutations succeed again
    const afterEndDeps = deps({
      now: new Date("2026-12-05T12:00:00.000Z"),
    });
    const editedAfterEnd = await updateCandidate(afterEndDeps, {
      eventId: scheduledEvent.id,
      id: alice.id,
      name: "Alice After End",
    });
    expect(editedAfterEnd.name).toBe("Alice After End");

    // Manual open blocks; closing after a live Vote unlocks create, update, and delete
    const manualEvent = await createEvent(deps(), { name: "Manual Event" });
    const queen = await createTitle(deps(), {
      eventId: manualEvent.id,
      name: "Queen",
      gender: "female",
    });
    const bob = await createCandidate(deps(), {
      eventId: manualEvent.id,
      name: "Bob",
      rollNo: "CS-01",
      gender: "male",
      photo: { body: makeJpeg(), contentType: "image/jpeg" },
    });
    const eve = await createCandidate(deps(), {
      eventId: manualEvent.id,
      name: "Eve",
      rollNo: "CS-02",
      gender: "female",
      photo: { body: makePng(), contentType: "image/png" },
    });

    await toggleEventVoting(deps(), {
      id: manualEvent.id,
      manualState: "open",
    });
    await submitVote(
      { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.10" },
      {
        eventId: manualEvent.id,
        choices: [{ titleId: queen.id, candidateId: eve.id }],
      },
    );

    const putsWhileOpen = storage.putCalls.length;
    for (const call of [
      () =>
        createCandidate(deps(), {
          eventId: manualEvent.id,
          name: "Carol",
          rollNo: "CS-03",
          gender: "female",
          photo: { body: makePng(), contentType: "image/png" },
        }),
      () =>
        updateCandidate(deps(), {
          eventId: manualEvent.id,
          id: bob.id,
          name: "Bob Edited",
        }),
      () =>
        deleteCandidate(deps(), {
          eventId: manualEvent.id,
          id: bob.id,
        }),
    ]) {
      await expect(call()).rejects.toMatchObject({
        code: "ROSTER_LOCKED",
        status: 409,
        message: expect.stringMatching(/currently open/i),
      });
    }
    expect(storage.putCalls).toHaveLength(putsWhileOpen);

    await toggleEventVoting(deps(), {
      id: manualEvent.id,
      manualState: "closed",
    });

    const carol = await createCandidate(deps(), {
      eventId: manualEvent.id,
      name: "Carol",
      rollNo: "CS-03",
      gender: "female",
      photo: { body: makeWebp(), contentType: "image/webp" },
    });
    const updatedBob = await updateCandidate(deps(), {
      eventId: manualEvent.id,
      id: bob.id,
      name: "Bob Renamed Closed",
    });
    expect(updatedBob.name).toBe("Bob Renamed Closed");

    await deleteCandidate(deps(), { eventId: manualEvent.id, id: carol.id });
    expect(
      (await listCandidates(deps(), { eventId: manualEvent.id }))
        .map((c) => c.id)
        .sort(),
    ).toEqual([bob.id, eve.id].sort());
    expect((await getEventById(deps(), { id: manualEvent.id })).voteCount).toBe(
      1,
    );
  });

  it("rolls back newly uploaded photo if the DB transaction fails after upload", async () => {
    const event = await createEvent(deps(), { name: "Race Event" });
    const originalPut = storage.put.bind(storage);
    let uploadedKey = "";

    storage.put = async (input) => {
      const stored = await originalPut(input);
      uploadedKey = stored.key;
      // Simulate event opening concurrently right while photo upload is in flight
      await ctx.db
        .update(events)
        .set({ manualState: "open" })
        .where(eq(events.id, event.id));
      return stored;
    };

    try {
      await expect(
        createCandidate(deps(), {
          eventId: event.id,
          name: "Concurrent Alice",
          rollNo: "CS-99",
          gender: "female",
          photo: { body: makeJpeg(), contentType: "image/jpeg" },
        }),
      ).rejects.toMatchObject({ code: "ROSTER_LOCKED", status: 409 });
    } finally {
      storage.put = originalPut;
    }

    expect(uploadedKey).not.toBe("");
    expect(storage.objects.has(uploadedKey)).toBe(false);
    expect(storage.deleteCalls).toContain(uploadedKey);
    expect(await listCandidates(deps(), { eventId: event.id })).toHaveLength(0);
  });

  it("blocks changing Candidate gender when at least one Title Choice exists in any Title, while allowing other edits and 0-choice gender changes", async () => {
    const event = await createEvent(deps(), { name: "Gender Lock Event" });
    const king = await createTitle(deps(), {
      eventId: event.id,
      name: "King",
      gender: "male",
    });
    const mrPopular = await createTitle(deps(), {
      eventId: event.id,
      name: "Mr. Popular",
      gender: "male",
    });

    const charlie = await createCandidate(deps(), {
      eventId: event.id,
      name: "Charlie",
      rollNo: "CS-01",
      gender: "male",
      photo: { body: makeJpeg(), contentType: "image/jpeg" },
    });
    const bob = await createCandidate(deps(), {
      eventId: event.id,
      name: "Bob",
      rollNo: "CS-02",
      gender: "male",
      photo: { body: makePng(), contentType: "image/png" },
    });
    const dave = await createCandidate(deps(), {
      eventId: event.id,
      name: "Dave",
      rollNo: "CS-03",
      gender: "male",
      photo: { body: makeWebp(), contentType: "image/webp" },
    });

    await toggleEventVoting(deps(), { id: event.id, manualState: "open" });
    // Bob receives a Title Choice only in Mr. Popular (the second Title), not King.
    await submitVote(
      { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.10" },
      {
        eventId: event.id,
        choices: [
          { titleId: king.id, candidateId: charlie.id },
          { titleId: mrPopular.id, candidateId: bob.id },
        ],
      },
    );
    await toggleEventVoting(deps(), { id: event.id, manualState: "closed" });

    // Changing gender on a Candidate with a recorded Title Choice fails with GENDER_LOCKED (409)
    // and rolls back any replacement photo uploaded during the attempt.
    const putsBefore = storage.putCalls.length;
    await expect(
      updateCandidate(deps(), {
        eventId: event.id,
        id: bob.id,
        gender: "female",
        photo: { body: makeJpeg(), contentType: "image/jpeg" },
      }),
    ).rejects.toMatchObject({
      name: CandidateError.name,
      code: "GENDER_LOCKED",
      status: 409,
    });
    expect(storage.putCalls).toHaveLength(putsBefore + 1);
    const rejectedPhotoKey = storage.putCalls.at(-1)!.key;
    expect(storage.objects.has(rejectedPhotoKey)).toBe(false);
    expect(storage.deleteCalls).toContain(rejectedPhotoKey);

    // Omitting gender succeeds even when Title Choices exist
    const editedOmitted = await updateCandidate(deps(), {
      eventId: event.id,
      id: bob.id,
      name: "Bob Renamed",
      rollNo: "CS-20",
    });
    expect(editedOmitted.name).toBe("Bob Renamed");
    expect(editedOmitted.rollNo).toBe("CS-20");
    expect(editedOmitted.gender).toBe("male");

    // Passing the same gender with a new photo also succeeds
    const editedSameGender = await updateCandidate(deps(), {
      eventId: event.id,
      id: bob.id,
      gender: "male",
      photo: { body: makeJpeg(), contentType: "image/jpeg" },
    });
    expect(editedSameGender.gender).toBe("male");
    expect(editedSameGender.photoKey).not.toBe(bob.photoKey);

    // Changing gender on a Candidate with 0 Title Choices succeeds
    const daveUpdated = await updateCandidate(deps(), {
      eventId: event.id,
      id: dave.id,
      gender: "female",
    });
    expect(daveUpdated.gender).toBe("female");
  });

  it("cascades Title Choices on Candidate delete while retaining zero-choice Vote rows, updating results, and cleaning up storage", async () => {
    const event = await createEvent(deps(), {
      name: "Cascade Candidate Event",
    });
    const king = await createTitle(deps(), {
      eventId: event.id,
      name: "King",
      gender: "male",
    });

    const bob = await createCandidate(deps(), {
      eventId: event.id,
      name: "Bob",
      rollNo: "CS-01",
      gender: "male",
      photo: { body: makeJpeg(), contentType: "image/jpeg" },
    });
    const charlie = await createCandidate(deps(), {
      eventId: event.id,
      name: "Charlie",
      rollNo: "CS-02",
      gender: "male",
      photo: { body: makePng(), contentType: "image/png" },
    });

    await toggleEventVoting(deps(), { id: event.id, manualState: "open" });
    // Vote 1 picks Bob (will be left with 0 Title Choices after Bob is deleted)
    await submitVote(
      { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.10" },
      {
        eventId: event.id,
        choices: [{ titleId: king.id, candidateId: bob.id }],
      },
    );
    // Vote 2 picks Charlie (remains unaffected)
    await submitVote(
      { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.11" },
      {
        eventId: event.id,
        choices: [{ titleId: king.id, candidateId: charlie.id }],
      },
    );
    await toggleEventVoting(deps(), { id: event.id, manualState: "closed" });

    // Best-effort storage failure must not fail Candidate deletion
    const originalDelete = storage.delete.bind(storage);
    storage.delete = async (key) => {
      storage.deleteCalls.push(key);
      throw new Error("Transient storage error");
    };
    try {
      await deleteCandidate(deps(), { eventId: event.id, id: bob.id });
    } finally {
      storage.delete = originalDelete;
    }

    expect(storage.deleteCalls).toContain(bob.photoKey);

    const remainingVotes = await ctx.db
      .select()
      .from(votes)
      .where(eq(votes.eventId, event.id));
    expect(remainingVotes).toHaveLength(2);

    const remainingChoices = await ctx.db
      .select()
      .from(titleChoices)
      .where(eq(titleChoices.eventId, event.id));
    expect(remainingChoices).toHaveLength(1);
    expect(remainingChoices[0]?.candidateId).toBe(charlie.id);

    const results = await getEventResults(
      { db: ctx.db, session: adminSession() },
      { eventId: event.id },
    );
    expect(results.totalVotes).toBe(2);
    expect(results.titles[0]?.totalTitleChoices).toBe(1);
    expect(results.titles[0]?.candidates.map((c) => c.candidateId)).toEqual([
      charlie.id,
    ]);
  });

  it("cascades Title Choices on Candidate delete while retaining zero-choice Vote rows, updating results, and cleaning up storage", async () => {
    const event = await createEvent(deps(), {
      name: "Cascade Candidate Event",
    });
    const king = await createTitle(deps(), {
      eventId: event.id,
      name: "King",
      gender: "male",
    });

    const bob = await createCandidate(deps(), {
      eventId: event.id,
      name: "Bob",
      rollNo: "CS-01",
      gender: "male",
      photo: { body: makeJpeg(), contentType: "image/jpeg" },
    });
    const charlie = await createCandidate(deps(), {
      eventId: event.id,
      name: "Charlie",
      rollNo: "CS-02",
      gender: "male",
      photo: { body: makePng(), contentType: "image/png" },
    });

    await toggleEventVoting(deps(), { id: event.id, manualState: "open" });
    // Vote 1 picks Bob (will be left with 0 Title Choices after Bob is deleted)
    await submitVote(
      { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.10" },
      {
        eventId: event.id,
        choices: [{ titleId: king.id, candidateId: bob.id }],
      },
    );
    // Vote 2 picks Charlie (remains unaffected)
    await submitVote(
      { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.11" },
      {
        eventId: event.id,
        choices: [{ titleId: king.id, candidateId: charlie.id }],
      },
    );
    await toggleEventVoting(deps(), { id: event.id, manualState: "closed" });

    // Best-effort storage failure must not fail Candidate deletion
    const originalDelete = storage.delete.bind(storage);
    storage.delete = async (key) => {
      storage.deleteCalls.push(key);
      throw new Error("Transient storage error");
    };
    try {
      await deleteCandidate(deps(), { eventId: event.id, id: bob.id });
    } finally {
      storage.delete = originalDelete;
    }

    expect(storage.deleteCalls).toContain(bob.photoKey);

    const remainingVotes = await ctx.db
      .select()
      .from(votes)
      .where(eq(votes.eventId, event.id));
    expect(remainingVotes).toHaveLength(2);

    const remainingChoices = await ctx.db
      .select()
      .from(titleChoices)
      .where(eq(titleChoices.eventId, event.id));
    expect(remainingChoices).toHaveLength(1);
    expect(remainingChoices[0]?.candidateId).toBe(charlie.id);

    const results = await getEventResults(
      { db: ctx.db, session: adminSession() },
      { eventId: event.id },
    );
    expect(results.totalVotes).toBe(2);
    expect(results.titles[0]?.totalTitleChoices).toBe(1);
    expect(results.titles[0]?.candidates.map((c) => c.candidateId)).toEqual([
      charlie.id,
    ]);
  });
});
