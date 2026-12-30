import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AuthError } from "@/lib/auth/admin-guard";
import {
  closeEventVoting,
  createEvent,
  deleteEvent,
  EventError,
  getEventById,
  getFeaturedEventPublicView,
  listEvents,
  openEventVoting,
  setFeaturedEvent,
  toggleEventVoting,
  updateEvent,
  updateEventEndsAt,
} from "@/lib/events/service";
import { submitVote } from "@/lib/votes/service";
import {
  adminSession,
  createTestContext,
  nonAdminSession,
  seedEventFixture,
  type TestContext,
} from "./harness";

const FIXED_NOW = new Date("2026-12-01T12:00:00.000Z");

describe("events service", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({
      schemaName: "test_events",
      session: adminSession(),
      now: FIXED_NOW,
    });
  });

  beforeEach(async () => {
    await ctx.db.execute(sql`TRUNCATE TABLE events CASCADE`);
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it("rejects unauthenticated and non-admin callers on every admin event operation", async () => {
    const fakeId = "00000000-0000-4000-8000-000000000099";

    for (const [session, expectedCode, expectedStatus] of [
      [null, "UNAUTHORIZED", 401] as const,
      [nonAdminSession(), "FORBIDDEN", 403] as const,
    ]) {
      const deps = {
        db: ctx.db,
        storage: ctx.storage,
        session,
        now: FIXED_NOW,
      };

      for (const call of [
        () => listEvents(deps),
        () => getEventById(deps, { id: fakeId }),
        () => createEvent(deps, { name: "2026 Fresher Welcome" }),
        () => updateEvent(deps, { id: fakeId, name: "Renamed" }),
        () =>
          updateEvent(deps, {
            id: fakeId,
            startsAt: new Date("2026-12-02T10:00:00.000Z"),
            endsAt: new Date("2026-12-02T12:00:00.000Z"),
          }),
        () => toggleEventVoting(deps, { id: fakeId, manualState: "open" }),
        () => toggleEventVoting(deps, { id: fakeId, manualState: "closed" }),
        () => openEventVoting(deps, { id: fakeId }),
        () => openEventVoting(deps, { id: fakeId, endsAt: null }),
        () => closeEventVoting(deps, { id: fakeId }),
        () => updateEventEndsAt(deps, { id: fakeId, endsAt: null }),
        () => setFeaturedEvent(deps, { eventId: fakeId }),
        () => deleteEvent(deps, { id: fakeId }),
      ]) {
        await expect(call()).rejects.toMatchObject({
          name: AuthError.name,
          code: expectedCode,
          status: expectedStatus,
        });
      }
    }
  });

  it("creates, validates, lists, and renames events with evaluated status", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };

    await expect(createEvent(deps, { name: "   " })).rejects.toMatchObject({
      name: EventError.name,
      code: "VALIDATION_ERROR",
      status: 400,
    });

    await expect(
      createEvent(deps, {
        name: "Bad Window",
        startsAt: new Date("2026-12-02T12:00:00.000Z"),
        endsAt: new Date("2026-12-02T12:00:00.000Z"),
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
    });

    await expect(
      createEvent(deps, {
        name: "Reversed Window",
        startsAt: new Date("2026-12-03T12:00:00.000Z"),
        endsAt: new Date("2026-12-02T12:00:00.000Z"),
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
    });

    const draft = await createEvent(deps, {
      name: "  2026-2027 Fresher Welcome  ",
    });
    expect(draft.name).toBe("2026-2027 Fresher Welcome");
    expect(draft.isFeatured).toBe(false);
    expect(draft.status).toBe("draft");
    expect(draft.isRosterLocked).toBe(false);
    expect(draft.candidateCount).toBe(0);
    expect(draft.voteCount).toBe(0);

    const scheduled = await createEvent(
      { ...deps, now: new Date("2026-12-01T12:01:00.000Z") },
      {
        name: "2027 Spring Gala",
        startsAt: new Date("2026-12-05T10:00:00.000Z"),
        endsAt: new Date("2026-12-05T18:00:00.000Z"),
      },
    );
    expect(scheduled.status).toBe("scheduled");
    expect(scheduled.isRosterLocked).toBe(false);

    const listed = await listEvents(deps);
    expect(listed.map((e) => e.id)).toEqual([scheduled.id, draft.id]);

    // Reject empty rename
    await expect(
      updateEvent(deps, { id: draft.id, name: "  " }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Reject invalid Date instances
    await expect(
      createEvent(deps, {
        name: "Invalid Start",
        startsAt: new Date("not-a-date"),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Reject updating endsAt to be <= existing startsAt
    await expect(
      updateEvent(deps, {
        id: scheduled.id,
        endsAt: new Date("2026-12-05T09:00:00.000Z"),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Reject updating startsAt to be >= existing endsAt
    await expect(
      updateEvent(deps, {
        id: scheduled.id,
        startsAt: new Date("2026-12-05T18:00:00.000Z"),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Reject invalid / unknown IDs
    await expect(
      updateEvent(deps, { id: "not-a-uuid", name: "Valid" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    await expect(
      updateEvent(deps, {
        id: "00000000-0000-4000-8000-000000000099",
        name: "Valid",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    const renamed = await updateEvent(deps, {
      id: draft.id,
      name: "  2026 Fresher Welcome (Updated) ",
    });
    expect(renamed.name).toBe("2026 Fresher Welcome (Updated)");
    expect(renamed.updatedAt.getTime()).toBeGreaterThanOrEqual(
      draft.updatedAt.getTime(),
    );
  });

  it("enforces exclusive Featured Event selection, DB partial unique index, and clearing", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };

    expect(
      await getFeaturedEventPublicView({ db: ctx.db, now: FIXED_NOW }),
    ).toBeNull();

    const first = await createEvent(deps, {
      name: "First Welcome",
      startsAt: new Date("2026-12-05T10:00:00.000Z"),
    });
    const second = await createEvent(deps, { name: "Second Welcome" });

    const featuredFirst = await setFeaturedEvent(deps, { eventId: first.id });
    expect(featuredFirst?.id).toBe(first.id);
    expect(featuredFirst?.isFeatured).toBe(true);

    const publicView = await getFeaturedEventPublicView({
      db: ctx.db,
      now: FIXED_NOW,
    });
    expect(publicView).toEqual({
      id: first.id,
      name: "First Welcome",
      startsAt: first.startsAt,
      endsAt: null,
      status: "scheduled",
      serverNow: FIXED_NOW,
      titles: [],
    });
    expect(publicView).not.toHaveProperty("voteCount");

    // Partial unique index directly rejects a second featured row at the DB level
    await expect(
      ctx.db.execute(
        sql`INSERT INTO events (name, is_featured) VALUES ('Illegal Second Featured', true)`,
      ),
    ).rejects.toThrow();

    // Switching featured event atomically unfeatures the first
    const featuredSecond = await setFeaturedEvent(deps, { eventId: second.id });
    expect(featuredSecond?.id).toBe(second.id);
    expect(featuredSecond?.isFeatured).toBe(true);

    const listed = await listEvents(deps);
    expect(listed.filter((e) => e.isFeatured).map((e) => e.id)).toEqual([
      second.id,
    ]);
    expect(listed[0]?.id).toBe(second.id);

    // Failed switch rolls back so previous featured event stays featured
    await expect(
      setFeaturedEvent(deps, {
        eventId: "00000000-0000-4000-8000-000000000099",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    expect(
      (await getFeaturedEventPublicView({ db: ctx.db, now: FIXED_NOW }))?.id,
    ).toBe(second.id);

    // Concurrent Featured Event switches serialize cleanly via advisory lock
    const concurrentResults = await Promise.all([
      setFeaturedEvent(deps, { eventId: first.id }),
      setFeaturedEvent(deps, { eventId: second.id }),
    ]);
    expect(concurrentResults.every((r) => r !== null)).toBe(true);
    const afterConcurrent = await listEvents(deps);
    expect(afterConcurrent.filter((e) => e.isFeatured)).toHaveLength(1);

    // Clearing featured event restores empty state
    expect(await setFeaturedEvent(deps, { eventId: null })).toBeNull();
    expect(
      await getFeaturedEventPublicView({ db: ctx.db, now: FIXED_NOW }),
    ).toBeNull();
  });

  it("permanently deletes events and restores empty state when the Featured Event is deleted", async () => {
    const deps = {
      db: ctx.db,
      storage: ctx.storage,
      session: adminSession(),
      now: FIXED_NOW,
    };

    const featured = await createEvent(deps, { name: "Featured To Delete" });
    const other = await createEvent(deps, { name: "Other Event" });
    await setFeaturedEvent(deps, { eventId: featured.id });

    await expect(
      deleteEvent(deps, { id: "00000000-0000-4000-8000-000000000099" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    const deleted = await deleteEvent(deps, { id: featured.id });
    expect(deleted).toEqual({ deletedId: featured.id, wasFeatured: true });

    expect(
      await getFeaturedEventPublicView({ db: ctx.db, now: FIXED_NOW }),
    ).toBeNull();
    const remaining = await listEvents(deps);
    expect(remaining.map((e) => e.id)).toEqual([other.id]);
  });

  it("toggles voting ON before startsAt and unlocks roster again when toggled OFF", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const startsAt = new Date("2026-12-05T10:00:00.000Z");
    const endsAt = new Date("2026-12-05T18:00:00.000Z");

    const event = await createEvent(deps, {
      name: "Scheduled Gala",
      startsAt,
      endsAt,
    });
    expect(event.status).toBe("scheduled");
    expect(event.manualState).toBeNull();
    expect(event.isRosterLocked).toBe(false);

    const opened = await toggleEventVoting(deps, {
      id: event.id,
      manualState: "open",
    });
    expect(opened.manualState).toBe("open");
    expect(opened.status).toBe("open");
    expect(opened.isRosterLocked).toBe(true);
    expect(opened.startsAt).toEqual(startsAt);
    expect(opened.endsAt).toEqual(endsAt);

    // Toggling OFF closes immediately and unlocks roster under pause-to-edit
    const closed = await toggleEventVoting(deps, {
      id: event.id,
      manualState: "closed",
    });
    expect(closed.manualState).toBe("closed");
    expect(closed.status).toBe("closed");
    expect(closed.isRosterLocked).toBe(false);

    const persisted = await getEventById(deps, { id: event.id });
    expect(persisted.manualState).toBe("closed");
    expect(persisted.isRosterLocked).toBe(false);
  });

  it("clears expired endsAt when toggling voting ON so voting stays open immediately", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const pastStart = new Date("2026-11-30T10:00:00.000Z");
    const pastEnd = new Date("2026-11-30T18:00:00.000Z");

    const event = await createEvent(deps, {
      name: "Past Event",
      startsAt: pastStart,
      endsAt: pastEnd,
    });
    expect(event.status).toBe("closed");
    expect(event.isRosterLocked).toBe(false);

    const reopened = await toggleEventVoting(deps, {
      id: event.id,
      manualState: "open",
    });
    expect(reopened.manualState).toBe("open");
    expect(reopened.endsAt).toBeNull();
    expect(reopened.status).toBe("open");
    expect(reopened.isRosterLocked).toBe(true);

    // Also clears endsAt when endsAt === now
    const atExactEnd = await updateEvent(deps, {
      id: event.id,
      endsAt: FIXED_NOW,
    });
    expect(atExactEnd.status).toBe("closed");
    expect(atExactEnd.isRosterLocked).toBe(false);
    const reopenedAtBoundary = await toggleEventVoting(deps, {
      id: event.id,
      manualState: "open",
    });
    expect(reopenedAtBoundary.endsAt).toBeNull();
    expect(reopenedAtBoundary.status).toBe("open");
  });

  it("re-arms automatic closing when updating endsAt to a future timestamp while open", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const event = await createEvent(deps, { name: "Flexible Event" });

    await toggleEventVoting(deps, { id: event.id, manualState: "open" });

    const newEnd = new Date("2026-12-01T14:00:00.000Z");
    const updated = await updateEvent(deps, { id: event.id, endsAt: newEnd });
    expect(updated.manualState).toBe("open");
    expect(updated.endsAt).toEqual(newEnd);
    expect(updated.status).toBe("open");

    const justBeforeEnd = await getEventById(
      { ...deps, now: new Date("2026-12-01T13:59:59.000Z") },
      { id: event.id },
    );
    expect(justBeforeEnd.status).toBe("open");
    expect(justBeforeEnd.isRosterLocked).toBe(true);

    const atEnd = await getEventById(
      { ...deps, now: newEnd },
      { id: event.id },
    );
    expect(atEnd.status).toBe("closed");
    expect(atEnd.isRosterLocked).toBe(false);

    // Clearing endsAt while open keeps voting open again
    const cleared = await updateEvent(deps, { id: event.id, endsAt: null });
    expect(cleared.endsAt).toBeNull();
    expect(cleared.status).toBe("open");

    // Clearing startsAt is also supported
    const withStart = await updateEvent(deps, {
      id: event.id,
      startsAt: new Date("2026-12-01T11:00:00.000Z"),
    });
    expect(withStart.startsAt).toEqual(new Date("2026-12-01T11:00:00.000Z"));
    const clearedStart = await updateEvent(deps, {
      id: event.id,
      startsAt: null,
    });
    expect(clearedStart.startsAt).toBeNull();
    expect(clearedStart.status).toBe("open");
  });

  it("unlocks the roster when manually toggled OFF during an active window while keeping existing Votes intact", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const startsAt = new Date("2026-12-01T10:00:00.000Z");
    const endsAt = new Date("2026-12-01T16:00:00.000Z");

    const seeded = await seedEventFixture(ctx.db, {
      name: "Active Window Event",
      startsAt,
      endsAt,
      now: FIXED_NOW,
      titles: [{ name: "King", gender: "male" }],
      candidates: [{ name: "Bob", rollNo: "1CS-1", gender: "male" }],
    });
    const event = await getEventById(deps, { id: seeded.event.id });
    expect(event.status).toBe("open");
    expect(event.isRosterLocked).toBe(true);

    await submitVote(
      { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.10" },
      {
        eventId: event.id,
        choices: [
          {
            titleId: seeded.titles[0].id,
            candidateId: seeded.candidates[0].id,
          },
        ],
      },
    );

    const paused = await toggleEventVoting(deps, {
      id: event.id,
      manualState: "closed",
    });
    expect(paused.manualState).toBe("closed");
    expect(paused.status).toBe("closed");
    expect(paused.isRosterLocked).toBe(false);

    const persistedPaused = await getEventById(deps, { id: event.id });
    expect(persistedPaused.voteCount).toBe(1);
    expect(persistedPaused.isRosterLocked).toBe(false);

    const extended = await updateEvent(deps, {
      id: event.id,
      endsAt: new Date("2026-12-01T20:00:00.000Z"),
    });
    expect(extended.manualState).toBe("closed");
    expect(extended.status).toBe("closed");
    expect(extended.isRosterLocked).toBe(false);

    const resumed = await toggleEventVoting(deps, {
      id: event.id,
      manualState: "open",
    });
    expect(resumed.manualState).toBe("open");
    expect(resumed.status).toBe("open");
    expect(resumed.isRosterLocked).toBe(true);
    expect(resumed.endsAt).toEqual(new Date("2026-12-01T20:00:00.000Z"));
  });

  it("stays unlocked when manually closed before voting opens and rejects invalid toggle inputs", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const event = await createEvent(deps, {
      name: "Future Event",
      startsAt: new Date("2026-12-10T10:00:00.000Z"),
    });

    const closed = await toggleEventVoting(deps, {
      id: event.id,
      manualState: "closed",
    });
    expect(closed.status).toBe("closed");
    expect(closed.manualState).toBe("closed");
    expect(closed.isRosterLocked).toBe(false);

    await expect(
      toggleEventVoting(deps, { id: "not-a-uuid", manualState: "open" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    await expect(
      toggleEventVoting(deps, {
        id: "00000000-0000-4000-8000-000000000099",
        manualState: "open",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    await expect(
      toggleEventVoting(deps, {
        id: event.id,
        manualState: "invalid" as "open",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
  });

  it("unlocks the roster when moving startsAt back to the future after an event already opened on schedule", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const event = await createEvent(deps, {
      name: "Already Started Event",
      startsAt: new Date("2026-12-01T10:00:00.000Z"),
    });
    expect(event.status).toBe("open");
    expect(event.isRosterLocked).toBe(true);

    const rescheduled = await updateEvent(deps, {
      id: event.id,
      startsAt: new Date("2026-12-10T10:00:00.000Z"),
    });
    expect(rescheduled.status).toBe("scheduled");
    expect(rescheduled.isRosterLocked).toBe(false);
  });

  it("opens, updates endsAt, and closes Events using the two-state voting lifecycle while syncing legacy fields", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const created = await createEvent(deps, { name: "Lifecycle Gala" });
    expect(created.isOpen).toBe(false);
    expect(created.endsAt).toBeNull();

    // Reject invalid or non-future endsAt when opening
    await expect(
      openEventVoting(deps, {
        id: created.id,
        endsAt: new Date("not-a-date"),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    await expect(
      openEventVoting(deps, { id: created.id, endsAt: FIXED_NOW }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    await expect(
      openEventVoting(deps, {
        id: created.id,
        endsAt: new Date("2026-12-01T11:59:59.000Z"),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Reject invalid/unknown Event IDs on all three operations
    for (const badId of [
      "not-a-uuid",
      "00000000-0000-4000-8000-000000000099",
    ]) {
      await expect(openEventVoting(deps, { id: badId })).rejects.toMatchObject({
        code: "NOT_FOUND",
        status: 404,
      });
      await expect(closeEventVoting(deps, { id: badId })).rejects.toMatchObject(
        { code: "NOT_FOUND", status: 404 },
      );
      await expect(
        updateEventEndsAt(deps, { id: badId, endsAt: null }),
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    }

    // Cannot update endsAt while never-opened / closed
    const futureEnd = new Date("2026-12-01T14:00:00.000Z");
    await expect(
      updateEventEndsAt(deps, { id: created.id, endsAt: futureEnd }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Open without end time (manual close only)
    const openedManual = await openEventVoting(deps, { id: created.id });
    expect(openedManual.isOpen).toBe(true);
    expect(openedManual.manualState).toBe("open");
    expect(openedManual.endsAt).toBeNull();
    expect(openedManual.status).toBe("open");
    expect(openedManual.isRosterLocked).toBe(true);

    // Reject invalid or non-future endsAt while open
    await expect(
      updateEventEndsAt(deps, {
        id: created.id,
        endsAt: new Date("not-a-date"),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    await expect(
      updateEventEndsAt(deps, { id: created.id, endsAt: FIXED_NOW }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    await expect(
      updateEventEndsAt(deps, {
        id: created.id,
        endsAt: new Date("2026-12-01T11:59:59.000Z"),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Set, extend, shorten, and clear endsAt while open
    const withEnd = await updateEventEndsAt(deps, {
      id: created.id,
      endsAt: futureEnd,
    });
    expect(withEnd.isOpen).toBe(true);
    expect(withEnd.manualState).toBe("open");
    expect(withEnd.endsAt).toEqual(futureEnd);
    expect(withEnd.status).toBe("open");

    const shorterEnd = new Date("2026-12-01T13:00:00.000Z");
    const shortened = await updateEventEndsAt(deps, {
      id: created.id,
      endsAt: shorterEnd,
    });
    expect(shortened.endsAt).toEqual(shorterEnd);

    const extendedEnd = new Date("2026-12-01T15:00:00.000Z");
    const extended = await updateEventEndsAt(deps, {
      id: created.id,
      endsAt: extendedEnd,
    });
    expect(extended.endsAt).toEqual(extendedEnd);

    const cleared = await updateEventEndsAt(deps, {
      id: created.id,
      endsAt: null,
    });
    expect(cleared.isOpen).toBe(true);
    expect(cleared.manualState).toBe("open");
    expect(cleared.endsAt).toBeNull();
    expect(cleared.status).toBe("open");

    // Re-arm future end time, then close manually (clears endsAt immediately)
    await updateEventEndsAt(deps, { id: created.id, endsAt: futureEnd });
    const closed = await closeEventVoting(deps, { id: created.id });
    expect(closed.isOpen).toBe(false);
    expect(closed.manualState).toBe("closed");
    expect(closed.endsAt).toBeNull();
    expect(closed.status).toBe("closed");
    expect(closed.isRosterLocked).toBe(false);

    // Reopen from manually closed with a future end time
    const reopenedWithEnd = await openEventVoting(deps, {
      id: created.id,
      endsAt: futureEnd,
    });
    expect(reopenedWithEnd.isOpen).toBe(true);
    expect(reopenedWithEnd.manualState).toBe("open");
    expect(reopenedWithEnd.endsAt).toEqual(futureEnd);
    expect(reopenedWithEnd.status).toBe("open");

    // Once auto-closed (now >= endsAt), updateEventEndsAt is rejected
    const afterEndDeps = {
      ...deps,
      now: new Date("2026-12-01T14:00:00.000Z"),
    };
    const autoClosed = await getEventById(afterEndDeps, { id: created.id });
    expect(autoClosed.isOpen).toBe(true);
    expect(autoClosed.endsAt).toEqual(futureEnd);
    expect(autoClosed.status).toBe("closed");
    expect(autoClosed.isRosterLocked).toBe(false);

    await expect(
      updateEventEndsAt(afterEndDeps, {
        id: created.id,
        endsAt: new Date("2026-12-01T16:00:00.000Z"),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    await expect(
      updateEventEndsAt(afterEndDeps, { id: created.id, endsAt: null }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Reopen cleanly from auto-closed state with a new future end time
    const nextEnd = new Date("2026-12-01T18:00:00.000Z");
    const reopenedFromAutoClose = await openEventVoting(afterEndDeps, {
      id: created.id,
      endsAt: nextEnd,
    });
    expect(reopenedFromAutoClose.isOpen).toBe(true);
    expect(reopenedFromAutoClose.manualState).toBe("open");
    expect(reopenedFromAutoClose.endsAt).toEqual(nextEnd);
    expect(reopenedFromAutoClose.status).toBe("open");

    // Reopen cleanly from auto-closed state with no end time (manual close only)
    const afterNextEndDeps = {
      ...deps,
      now: new Date("2026-12-01T18:00:00.000Z"),
    };
    const reopenedManualFromAutoClose = await openEventVoting(
      afterNextEndDeps,
      {
        id: created.id,
        endsAt: null,
      },
    );
    expect(reopenedManualFromAutoClose.isOpen).toBe(true);
    expect(reopenedManualFromAutoClose.manualState).toBe("open");
    expect(reopenedManualFromAutoClose.endsAt).toBeNull();
    expect(reopenedManualFromAutoClose.status).toBe("open");

    // Legacy toggleEventVoting keeps isOpen synchronized
    const legacyClosed = await toggleEventVoting(afterNextEndDeps, {
      id: created.id,
      manualState: "closed",
    });
    expect(legacyClosed.isOpen).toBe(false);
    expect(legacyClosed.manualState).toBe("closed");

    const legacyOpened = await toggleEventVoting(afterNextEndDeps, {
      id: created.id,
      manualState: "open",
    });
    expect(legacyOpened.isOpen).toBe(true);
    expect(legacyOpened.manualState).toBe("open");

    // List summary also exposes isOpen
    const listed = await listEvents(afterNextEndDeps);
    expect(listed[0]?.isOpen).toBe(true);
  });
});
