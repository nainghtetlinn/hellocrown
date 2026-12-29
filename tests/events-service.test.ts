import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AuthError } from "@/lib/auth/admin-guard";
import {
  createEvent,
  deleteEvent,
  EventError,
  getEventById,
  getFeaturedEventSummary,
  listEvents,
  setFeaturedEvent,
  updateEvent,
} from "@/lib/events/service";
import {
  adminSession,
  createTestContext,
  nonAdminSession,
  type TestContext,
} from "./harness";

const FIXED_NOW = new Date("2026-12-01T12:00:00.000Z");

describe("events service", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({
      session: adminSession(),
      now: FIXED_NOW,
    });
  });

  beforeEach(async () => {
    await ctx.db.execute(sql`TRUNCATE TABLE events CASCADE`);
  });

  afterAll(async () => {
    await ctx.close();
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
    expect(draft.hasOpenedVoting).toBe(false);
    expect(draft.candidateCount).toBe(0);
    expect(draft.ballotCount).toBe(0);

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
      await getFeaturedEventSummary({ db: ctx.db, now: FIXED_NOW }),
    ).toBeNull();

    const first = await createEvent(deps, {
      name: "First Welcome",
      startsAt: new Date("2026-12-05T10:00:00.000Z"),
    });
    const second = await createEvent(deps, { name: "Second Welcome" });

    const featuredFirst = await setFeaturedEvent(deps, { eventId: first.id });
    expect(featuredFirst?.id).toBe(first.id);
    expect(featuredFirst?.isFeatured).toBe(true);

    const publicView = await getFeaturedEventSummary({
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
    });
    expect(publicView).not.toHaveProperty("ballotCount");
    expect(publicView).not.toHaveProperty("hasOpenedVoting");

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
      (await getFeaturedEventSummary({ db: ctx.db, now: FIXED_NOW }))?.id,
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
      await getFeaturedEventSummary({ db: ctx.db, now: FIXED_NOW }),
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
      await getFeaturedEventSummary({ db: ctx.db, now: FIXED_NOW }),
    ).toBeNull();
    const remaining = await listEvents(deps);
    expect(remaining.map((e) => e.id)).toEqual([other.id]);
  });
});
