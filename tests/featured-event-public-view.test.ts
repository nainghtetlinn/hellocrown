import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createCandidate } from "@/lib/candidates/service";
import {
  closeEventVoting,
  createEvent,
  getFeaturedEventPublicView,
  openEventVoting,
  setFeaturedEvent,
  toggleEventVoting,
} from "@/lib/events/service";
import { createTitle, reorderTitles } from "@/lib/titles/service";
import { adminSession, createTestContext, type TestContext } from "./harness";

const FIXED_NOW = new Date("2026-12-01T12:00:00.000Z");

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

function photo() {
  return {
    body: PNG_BYTES,
    contentType: "image/png",
  };
}

describe("getFeaturedEventPublicView", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({
      schemaName: "test_public_view",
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

  function adminDeps() {
    return {
      db: ctx.db,
      storage: ctx.storage,
      session: adminSession(),
      now: FIXED_NOW,
    };
  }

  it("returns null when no Featured Event is configured", async () => {
    await createEvent(
      { db: ctx.db, session: adminSession(), now: FIXED_NOW },
      { name: "Non-featured Event" },
    );

    const view = await getFeaturedEventPublicView({
      db: ctx.db,
      now: FIXED_NOW,
    });

    expect(view).toBeNull();
  });

  it("returns ordered Titles with only gender-matching Candidates and omits Titles with zero eligible Candidates", async () => {
    const deps = adminDeps();

    const otherEvent = await createEvent(deps, { name: "Other Event" });
    await createCandidate(deps, {
      eventId: otherEvent.id,
      name: "Other Male",
      rollNo: "O-1",
      gender: "male",
      photo: photo(),
    });

    const featured = await createEvent(deps, {
      name: "2026-2027 Fresher Welcome",
      startsAt: new Date("2026-12-01T14:00:00.000Z"),
      endsAt: new Date("2026-12-01T16:00:00.000Z"),
    });
    await setFeaturedEvent(deps, { eventId: featured.id });

    const king = await createTitle(deps, {
      eventId: featured.id,
      name: "King",
      gender: "male",
    });
    const queen = await createTitle(deps, {
      eventId: featured.id,
      name: "Queen",
      gender: "female",
    });
    const mrPopular = await createTitle(deps, {
      eventId: featured.id,
      name: "Mr. Popular",
      gender: "male",
    });

    await reorderTitles(deps, {
      eventId: featured.id,
      orderedIds: [mrPopular.id, queen.id, king.id],
    });

    const alice = await createCandidate(
      { ...deps, now: new Date("2026-12-01T12:00:01.000Z") },
      {
        eventId: featured.id,
        name: "Alice",
        rollNo: "1CS-1",
        gender: "female",
        photo: photo(),
      },
    );
    const bob = await createCandidate(
      { ...deps, now: new Date("2026-12-01T12:00:02.000Z") },
      {
        eventId: featured.id,
        name: "Bob",
        rollNo: "1CS-2",
        gender: "male",
        photo: photo(),
      },
    );
    const charlie = await createCandidate(
      { ...deps, now: new Date("2026-12-01T12:00:03.000Z") },
      {
        eventId: featured.id,
        name: "Charlie",
        rollNo: "1CS-3",
        gender: "male",
        photo: photo(),
      },
    );

    const view = await getFeaturedEventPublicView({
      db: ctx.db,
      now: FIXED_NOW,
    });

    expect(view).not.toBeNull();
    expect(view?.id).toBe(featured.id);
    expect(view?.name).toBe("2026-2027 Fresher Welcome");
    expect(view?.status).toBe("scheduled");
    expect(view?.startsAt).toEqual(new Date("2026-12-01T14:00:00.000Z"));
    expect(view?.endsAt).toEqual(new Date("2026-12-01T16:00:00.000Z"));
    expect(view?.serverNow).toEqual(FIXED_NOW);

    expect(view?.titles.map((t) => t.name)).toEqual([
      "Mr. Popular",
      "Queen",
      "King",
    ]);
    expect(view?.titles[0]?.candidates).toEqual([
      {
        id: bob.id,
        name: "Bob",
        rollNo: "1CS-2",
        photoUrl: bob.photoUrl,
      },
      {
        id: charlie.id,
        name: "Charlie",
        rollNo: "1CS-3",
        photoUrl: charlie.photoUrl,
      },
    ]);
    expect(view?.titles[1]?.candidates).toEqual([
      {
        id: alice.id,
        name: "Alice",
        rollNo: "1CS-1",
        photoUrl: alice.photoUrl,
      },
    ]);
    expect(view?.titles[2]?.candidates.map((c) => c.id)).toEqual([
      bob.id,
      charlie.id,
    ]);

    // Ensure strict public allowlist at every level of the DTO
    expect(Object.keys(view!).sort()).toEqual([
      "endsAt",
      "id",
      "name",
      "serverNow",
      "startsAt",
      "status",
      "titles",
    ]);

    for (const title of view!.titles) {
      expect(Object.keys(title).sort()).toEqual([
        "candidates",
        "gender",
        "id",
        "name",
        "sortOrder",
      ]);
      for (const candidate of title.candidates) {
        expect(Object.keys(candidate).sort()).toEqual([
          "id",
          "name",
          "photoUrl",
          "rollNo",
        ]);
      }
    }
  });

  it("omits Titles with zero eligible Candidates even when the other gender has Candidates", async () => {
    const deps = adminDeps();

    const featured = await createEvent(deps, {
      name: "Male Only So Far",
      startsAt: new Date("2026-12-01T14:00:00.000Z"),
    });
    await setFeaturedEvent(deps, { eventId: featured.id });
    await createTitle(deps, {
      eventId: featured.id,
      name: "King",
      gender: "male",
    });
    await createTitle(deps, {
      eventId: featured.id,
      name: "Queen",
      gender: "female",
    });
    await createCandidate(deps, {
      eventId: featured.id,
      name: "Only Male",
      rollNo: "1CS-10",
      gender: "male",
      photo: photo(),
    });

    const view = await getFeaturedEventPublicView({
      db: ctx.db,
      now: FIXED_NOW,
    });

    expect(view?.titles.map((t) => t.name)).toEqual(["King"]);
  });

  it("reflects draft, scheduled, open, and closed statuses dynamically including manual toggles and omits titles when draft or closed", async () => {
    const deps = adminDeps();

    const draft = await createEvent(deps, { name: "Draft Event" });
    await setFeaturedEvent(deps, { eventId: draft.id });
    await createTitle(deps, {
      eventId: draft.id,
      name: "King",
      gender: "male",
    });
    await createCandidate(deps, {
      eventId: draft.id,
      name: "Draft Candidate",
      rollNo: "D-1",
      gender: "male",
      photo: photo(),
    });

    const draftView = await getFeaturedEventPublicView({
      db: ctx.db,
      now: FIXED_NOW,
    });
    expect(draftView?.status).toBe("draft");
    expect(draftView?.titles).toEqual([]);

    const scheduled = await createEvent(deps, {
      name: "Scheduled Event",
      startsAt: new Date("2026-12-01T13:00:00.000Z"),
      endsAt: new Date("2026-12-01T15:00:00.000Z"),
    });
    await setFeaturedEvent(deps, { eventId: scheduled.id });
    await createTitle(deps, {
      eventId: scheduled.id,
      name: "King",
      gender: "male",
    });
    await createCandidate(deps, {
      eventId: scheduled.id,
      name: "Scheduled Candidate",
      rollNo: "S-1",
      gender: "male",
      photo: photo(),
    });

    const scheduledView = await getFeaturedEventPublicView({
      db: ctx.db,
      now: new Date("2026-12-01T12:30:00.000Z"),
    });
    expect(scheduledView?.status).toBe("scheduled");
    expect(scheduledView?.titles).toHaveLength(1);

    const openView = await getFeaturedEventPublicView({
      db: ctx.db,
      now: new Date("2026-12-01T13:30:00.000Z"),
    });
    expect(openView?.status).toBe("open");
    expect(openView?.titles).toHaveLength(1);

    const closedView = await getFeaturedEventPublicView({
      db: ctx.db,
      now: new Date("2026-12-01T15:00:00.000Z"),
    });
    expect(closedView?.status).toBe("closed");
    expect(closedView?.titles).toEqual([]);

    // Manual override ON opens immediately even before startsAt
    await toggleEventVoting(deps, {
      id: scheduled.id,
      manualState: "open",
    });
    expect(
      (
        await getFeaturedEventPublicView({
          db: ctx.db,
          now: new Date("2026-12-01T12:30:00.000Z"),
        })
      )?.status,
    ).toBe("open");

    // Manual override OFF closes immediately even inside the scheduled window
    await toggleEventVoting(deps, {
      id: scheduled.id,
      manualState: "closed",
    });
    const manuallyClosedView = await getFeaturedEventPublicView({
      db: ctx.db,
      now: new Date("2026-12-01T13:30:00.000Z"),
    });
    expect(manuallyClosedView?.status).toBe("closed");
    expect(manuallyClosedView?.titles).toEqual([]);
  });

  it("supports the two-state voting lifecycle with open/auto-ended/manual-closed public views", async () => {
    const deps = adminDeps();

    const event = await createEvent(deps, { name: "Two-State Public Gala" });
    await setFeaturedEvent(deps, { eventId: event.id });
    await createTitle(deps, {
      eventId: event.id,
      name: "King",
      gender: "male",
    });
    await createCandidate(deps, {
      eventId: event.id,
      name: "Bob",
      rollNo: "TS-1",
      gender: "male",
      photo: photo(),
    });

    // Open with a future end time
    const futureEnd = new Date("2026-12-01T14:00:00.000Z");
    await openEventVoting(deps, { id: event.id, endsAt: futureEnd });

    const openView = await getFeaturedEventPublicView({
      db: ctx.db,
      now: FIXED_NOW,
    });
    expect(openView?.status).toBe("open");
    expect(openView?.endsAt).toEqual(futureEnd);
    expect(openView?.titles).toHaveLength(1);

    // After endsAt passes: closed, endsAt retained, titles omitted
    const autoClosedView = await getFeaturedEventPublicView({
      db: ctx.db,
      now: new Date("2026-12-01T14:00:00.000Z"),
    });
    expect(autoClosedView?.status).toBe("closed");
    expect(autoClosedView?.endsAt).toEqual(futureEnd);
    expect(autoClosedView?.titles).toEqual([]);

    // Reopen with end time, then close manually: closed, endsAt cleared, titles omitted
    await openEventVoting(
      { ...deps, now: new Date("2026-12-01T14:05:00.000Z") },
      { id: event.id, endsAt: new Date("2026-12-01T18:00:00.000Z") },
    );
    await closeEventVoting(
      { ...deps, now: new Date("2026-12-01T14:10:00.000Z") },
      { id: event.id },
    );

    const manualClosedView = await getFeaturedEventPublicView({
      db: ctx.db,
      now: new Date("2026-12-01T14:10:00.000Z"),
    });
    expect(manualClosedView?.status).toBe("closed");
    expect(manualClosedView?.endsAt).toBeNull();
    expect(manualClosedView?.titles).toEqual([]);
  });
});
