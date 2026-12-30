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

  it("creates, validates, lists, and renames events starting Closed with no end time", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };

    await expect(createEvent(deps, { name: "   " })).rejects.toMatchObject({
      name: EventError.name,
      code: "VALIDATION_ERROR",
      status: 400,
    });

    const first = await createEvent(deps, {
      name: "  2026-2027 Fresher Welcome  ",
    });
    expect(first.name).toBe("2026-2027 Fresher Welcome");
    expect(first.isFeatured).toBe(false);
    expect(first.isOpen).toBe(false);
    expect(first.endsAt).toBeNull();
    expect(first.status).toBe("closed");
    expect(first.isRosterLocked).toBe(false);
    expect(first.candidateCount).toBe(0);
    expect(first.voteCount).toBe(0);

    const second = await createEvent(
      { ...deps, now: new Date("2026-12-01T12:01:00.000Z") },
      { name: "2027 Spring Gala" },
    );
    expect(second.status).toBe("closed");
    expect(second.isOpen).toBe(false);
    expect(second.isRosterLocked).toBe(false);

    const listed = await listEvents(deps);
    expect(listed.map((e) => e.id)).toEqual([second.id, first.id]);

    // Reject empty rename
    await expect(
      updateEvent(deps, { id: first.id, name: "  " }),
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
      id: first.id,
      name: "  2026 Fresher Welcome (Updated) ",
    });
    expect(renamed.name).toBe("2026 Fresher Welcome (Updated)");
    expect(renamed.updatedAt.getTime()).toBeGreaterThanOrEqual(
      first.updatedAt.getTime(),
    );
  });

  it("enforces exclusive Featured Event selection, DB partial unique index, and clearing", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };

    expect(
      await getFeaturedEventPublicView({ db: ctx.db, now: FIXED_NOW }),
    ).toBeNull();

    const first = await createEvent(deps, { name: "First Welcome" });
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
      endsAt: null,
      status: "closed",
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

  it("opens, updates endsAt, and closes Events using the two-state voting lifecycle", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const created = await createEvent(deps, { name: "Lifecycle Gala" });
    expect(created.isOpen).toBe(false);
    expect(created.endsAt).toBeNull();
    expect(created.status).toBe("closed");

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

    // Set, shorten, extend, and clear endsAt while open
    const withEnd = await updateEventEndsAt(deps, {
      id: created.id,
      endsAt: futureEnd,
    });
    expect(withEnd.isOpen).toBe(true);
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
    expect(cleared.endsAt).toBeNull();
    expect(cleared.status).toBe("open");

    // Re-arm future end time, then close manually (clears endsAt immediately)
    await updateEventEndsAt(deps, { id: created.id, endsAt: futureEnd });
    const closed = await closeEventVoting(deps, { id: created.id });
    expect(closed.isOpen).toBe(false);
    expect(closed.endsAt).toBeNull();
    expect(closed.status).toBe("closed");
    expect(closed.isRosterLocked).toBe(false);

    // Reopen from manually closed with a future end time
    const reopenedWithEnd = await openEventVoting(deps, {
      id: created.id,
      endsAt: futureEnd,
    });
    expect(reopenedWithEnd.isOpen).toBe(true);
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
    expect(reopenedManualFromAutoClose.endsAt).toBeNull();
    expect(reopenedManualFromAutoClose.status).toBe("open");

    // List summary also exposes isOpen
    const listed = await listEvents(afterNextEndDeps);
    expect(listed[0]?.isOpen).toBe(true);
  });

  it("unlocks the roster when manually closed while keeping existing Votes intact, and clears endsAt", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const endsAt = new Date("2026-12-01T16:00:00.000Z");

    const seeded = await seedEventFixture(ctx.db, {
      name: "Active Window Event",
      isOpen: true,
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

    const paused = await closeEventVoting(deps, { id: event.id });
    expect(paused.isOpen).toBe(false);
    expect(paused.endsAt).toBeNull();
    expect(paused.status).toBe("closed");
    expect(paused.isRosterLocked).toBe(false);

    const persistedPaused = await getEventById(deps, { id: event.id });
    expect(persistedPaused.voteCount).toBe(1);
    expect(persistedPaused.isRosterLocked).toBe(false);

    const newEnd = new Date("2026-12-01T20:00:00.000Z");
    const resumed = await openEventVoting(deps, {
      id: event.id,
      endsAt: newEnd,
    });
    expect(resumed.isOpen).toBe(true);
    expect(resumed.status).toBe("open");
    expect(resumed.isRosterLocked).toBe(true);
    expect(resumed.endsAt).toEqual(newEnd);
  });
});
