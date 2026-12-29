import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { events, titles } from "@/db/schema";
import { AuthError } from "@/lib/auth/admin-guard";
import { createEvent, deleteEvent, EventError } from "@/lib/events/service";
import { PRESET_TITLES } from "@/lib/titles/constants";
import {
  createTitle,
  deleteTitle,
  listTitles,
  reorderTitles,
  TitleError,
  updateTitle,
} from "@/lib/titles/service";
import {
  adminSession,
  createTestContext,
  nonAdminSession,
  type TestContext,
} from "./harness";

const FIXED_NOW = new Date("2026-12-01T12:00:00.000Z");

describe("titles service", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({
      schemaName: "test_titles",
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

  it("exposes the 6 preset Titles with binary genders", () => {
    expect(PRESET_TITLES).toEqual([
      { name: "King", gender: "male" },
      { name: "Queen", gender: "female" },
      { name: "Prince", gender: "male" },
      { name: "Princess", gender: "female" },
      { name: "Mr. Popular", gender: "male" },
      { name: "Ms. Popular", gender: "female" },
    ]);
  });

  it("rejects unauthenticated and non-admin callers on every Title operation", async () => {
    const adminDeps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const event = await createEvent(adminDeps, { name: "2026 Welcome" });
    const fakeTitleId = "00000000-0000-4000-8000-000000000099";

    for (const [session, expectedCode, expectedStatus] of [
      [null, "UNAUTHORIZED", 401] as const,
      [nonAdminSession(), "FORBIDDEN", 403] as const,
    ]) {
      const deps = { db: ctx.db, session, now: FIXED_NOW };

      for (const call of [
        () => listTitles(deps, { eventId: event.id }),
        () =>
          createTitle(deps, {
            eventId: event.id,
            name: "King",
            gender: "male",
          }),
        () =>
          updateTitle(deps, {
            eventId: event.id,
            id: fakeTitleId,
            name: "Duke",
          }),
        () =>
          reorderTitles(deps, {
            eventId: event.id,
            orderedIds: [fakeTitleId],
          }),
        () =>
          deleteTitle(deps, {
            eventId: event.id,
            id: fakeTitleId,
          }),
      ]) {
        await expect(call()).rejects.toMatchObject({
          name: AuthError.name,
          code: expectedCode,
          status: expectedStatus,
        });
      }
    }
  });

  it("validates names, binary genders, and case-insensitive uniqueness per Event", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const event = await createEvent(deps, { name: "2026 Fresher Welcome" });
    const otherEvent = await createEvent(deps, {
      name: "2027 Fresher Welcome",
    });

    // Reject empty name and non-binary gender
    await expect(
      createTitle(deps, { eventId: event.id, name: "   ", gender: "male" }),
    ).rejects.toMatchObject({
      name: TitleError.name,
      code: "VALIDATION_ERROR",
      status: 400,
    });
    await expect(
      createTitle(deps, {
        eventId: event.id,
        name: "All Star",
        gender: "all",
      }),
    ).rejects.toMatchObject({
      name: TitleError.name,
      code: "VALIDATION_ERROR",
      status: 400,
    });

    const king = await createTitle(deps, {
      eventId: event.id,
      name: "  King  ",
      gender: "male",
    });
    const queen = await createTitle(deps, {
      eventId: event.id,
      name: "Queen",
      gender: "female",
    });
    expect(king).toMatchObject({
      eventId: event.id,
      name: "King",
      gender: "male",
      sortOrder: 0,
    });
    expect(queen.sortOrder).toBe(1);

    // Same name in a different Event is allowed
    const otherKing = await createTitle(deps, {
      eventId: otherEvent.id,
      name: "king",
      gender: "male",
    });
    expect(otherKing.eventId).toBe(otherEvent.id);

    // Case-insensitive duplicate in the same Event is rejected
    await expect(
      createTitle(deps, { eventId: event.id, name: "KING", gender: "male" }),
    ).rejects.toMatchObject({ code: "DUPLICATE_NAME", status: 409 });

    // Direct DB unique index rejects duplicate even bypassing the service
    await expect(
      ctx.db.execute(
        sql`INSERT INTO titles (event_id, name, gender, sort_order) VALUES (${event.id}, 'kInG', 'male', 99)`,
      ),
    ).rejects.toThrow();

    // Renaming to duplicate (case-insensitive) is rejected
    await expect(
      updateTitle(deps, {
        eventId: event.id,
        id: queen.id,
        name: "king",
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_NAME", status: 409 });

    // Cross-event update/delete is rejected as NOT_FOUND
    await expect(
      updateTitle(deps, {
        eventId: otherEvent.id,
        id: king.id,
        name: "Emperor",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    await expect(
      deleteTitle(deps, { eventId: otherEvent.id, id: king.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
  });

  it("renames, updates gender, reorders, deletes, and cascades Titles on Event delete", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const event = await createEvent(deps, {
      name: "2026 Fresher Welcome",
      titles: [
        { name: "King", gender: "male" },
        { name: "Queen", gender: "female" },
        { name: "Best Smile", gender: "female" },
      ],
    });
    const otherEvent = await createEvent(deps, {
      name: "Other Event",
      titles: [{ name: "Prince", gender: "male" }],
    });
    const [king, queen, bestSmile] = await listTitles(deps, {
      eventId: event.id,
    });
    const [otherTitle] = await listTitles(deps, { eventId: otherEvent.id });

    // Rename (including changing case of same title) & gender update work
    const updatedSmile = await updateTitle(deps, {
      eventId: event.id,
      id: bestSmile.id,
      name: "Mr. Congeniality",
      gender: "male",
    });
    expect(updatedSmile).toMatchObject({
      id: bestSmile.id,
      name: "Mr. Congeniality",
      gender: "male",
    });
    const recasedKing = await updateTitle(deps, {
      eventId: event.id,
      id: king.id,
      name: "KING",
    });
    expect(recasedKing.name).toBe("KING");

    // Reorder rejects incomplete, duplicate, or foreign ID lists
    await expect(
      reorderTitles(deps, {
        eventId: event.id,
        orderedIds: [king.id, queen.id],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    await expect(
      reorderTitles(deps, {
        eventId: event.id,
        orderedIds: [king.id, king.id, bestSmile.id],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    await expect(
      reorderTitles(deps, {
        eventId: event.id,
        orderedIds: [king.id, queen.id, otherTitle.id],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    const reordered = await reorderTitles(deps, {
      eventId: event.id,
      orderedIds: [bestSmile.id, queen.id, king.id],
    });
    expect(reordered.map((t) => [t.id, t.sortOrder])).toEqual([
      [bestSmile.id, 0],
      [queen.id, 1],
      [king.id, 2],
    ]);

    const listedAfterReorder = await listTitles(deps, { eventId: event.id });
    expect(listedAfterReorder.map((t) => t.id)).toEqual([
      bestSmile.id,
      queen.id,
      king.id,
    ]);

    // Delete single title
    expect(
      await deleteTitle(deps, { eventId: event.id, id: queen.id }),
    ).toEqual({ deletedId: queen.id });
    expect(
      (await listTitles(deps, { eventId: event.id })).map((t) => t.id),
    ).toEqual([bestSmile.id, king.id]);

    // Deleting the Event cascades and removes all remaining Titles
    await deleteEvent({ ...deps, storage: ctx.storage }, { id: event.id });
    const remainingRows = await ctx.db
      .select()
      .from(titles)
      .where(eq(titles.eventId, event.id));
    expect(remainingRows).toHaveLength(0);

    // Reordering an Event with 0 Titles returns [] cleanly
    const emptyEvent = await createEvent(deps, { name: "Empty Event" });
    expect(
      await reorderTitles(deps, { eventId: emptyEvent.id, orderedIds: [] }),
    ).toEqual([]);
  });

  it("locks Title mutations once startsAt passes", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const scheduledEvent = await createEvent(deps, {
      name: "Scheduled Event",
      startsAt: new Date("2026-12-05T10:00:00.000Z"),
      titles: [
        { name: "King", gender: "male" },
        { name: "Queen", gender: "female" },
      ],
    });
    const [t1, t2] = await listTitles(deps, { eventId: scheduledEvent.id });

    const afterStartDeps = {
      ...deps,
      now: new Date("2026-12-05T10:00:00.000Z"),
    };
    for (const call of [
      () =>
        createTitle(afterStartDeps, {
          eventId: scheduledEvent.id,
          name: "Prince",
          gender: "male",
        }),
      () =>
        updateTitle(afterStartDeps, {
          eventId: scheduledEvent.id,
          id: t1.id,
          name: "Emperor",
        }),
      () =>
        reorderTitles(afterStartDeps, {
          eventId: scheduledEvent.id,
          orderedIds: [t2.id, t1.id],
        }),
      () =>
        deleteTitle(afterStartDeps, { eventId: scheduledEvent.id, id: t1.id }),
    ]) {
      await expect(call()).rejects.toMatchObject({
        code: "ROSTER_LOCKED",
        status: 409,
      });
    }
  });

  it("locks Title mutations when manualState='open' and stays permanently locked when hasOpenedVoting=true after closing", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };
    const event = await createEvent(deps, {
      name: "Manual Open",
      titles: [
        { name: "King", gender: "male" },
        { name: "Queen", gender: "female" },
      ],
    });
    const [m1, m2] = await listTitles(deps, { eventId: event.id });

    await ctx.db
      .update(events)
      .set({ manualState: "open" })
      .where(eq(events.id, event.id));

    for (const call of [
      () =>
        createTitle(deps, {
          eventId: event.id,
          name: "Prince",
          gender: "male",
        }),
      () =>
        updateTitle(deps, {
          eventId: event.id,
          id: m1.id,
          name: "Emperor",
        }),
      () =>
        reorderTitles(deps, {
          eventId: event.id,
          orderedIds: [m2.id, m1.id],
        }),
      () => deleteTitle(deps, { eventId: event.id, id: m1.id }),
    ]) {
      await expect(call()).rejects.toMatchObject({
        code: "ROSTER_LOCKED",
        status: 409,
      });
    }

    await ctx.db
      .update(events)
      .set({ manualState: "closed", hasOpenedVoting: true })
      .where(eq(events.id, event.id));

    for (const call of [
      () =>
        createTitle(deps, {
          eventId: event.id,
          name: "Prince",
          gender: "male",
        }),
      () =>
        updateTitle(deps, {
          eventId: event.id,
          id: m1.id,
          name: "Emperor",
        }),
      () =>
        reorderTitles(deps, {
          eventId: event.id,
          orderedIds: [m2.id, m1.id],
        }),
      () => deleteTitle(deps, { eventId: event.id, id: m1.id }),
    ]) {
      await expect(call()).rejects.toMatchObject({
        code: "ROSTER_LOCKED",
        status: 409,
      });
    }
  });

  it("seeds preset and custom Titles atomically during Event creation and rejects invalid or duplicate Title lists", async () => {
    const deps = { db: ctx.db, session: adminSession(), now: FIXED_NOW };

    const event = await createEvent(deps, {
      name: "2026 Fresher Welcome",
      titles: [
        PRESET_TITLES[0],
        PRESET_TITLES[1],
        { name: "  Best Outfit  ", gender: "female" },
      ],
    });

    const seeded = await listTitles(deps, { eventId: event.id });
    expect(seeded.map((t) => [t.name, t.gender, t.sortOrder])).toEqual([
      ["King", "male", 0],
      ["Queen", "female", 1],
      ["Best Outfit", "female", 2],
    ]);

    // Duplicate preset/custom titles (case-insensitive) are rejected before creating the event
    await expect(
      createEvent(deps, {
        name: "Should Reject Duplicate",
        titles: [
          { name: "King", gender: "male" },
          { name: "king", gender: "male" },
        ],
      }),
    ).rejects.toMatchObject({
      name: EventError.name,
      code: "VALIDATION_ERROR",
      status: 400,
    });

    // Non-binary gender is rejected before creating the event
    await expect(
      createEvent(deps, {
        name: "Should Reject Gender",
        titles: [{ name: "Star", gender: "mixed" }],
      }),
    ).rejects.toMatchObject({
      name: EventError.name,
      code: "VALIDATION_ERROR",
      status: 400,
    });

    const allEvents = await ctx.db.select().from(events);
    expect(allEvents.map((e) => e.id)).toEqual([event.id]);
  });
});
