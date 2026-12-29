import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createCandidate } from "@/lib/candidates/service";
import {
  createEvent,
  getFeaturedEventPublicView,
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
    await ctx.close();
  });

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
    const adminDeps = {
      db: ctx.db,
      storage: ctx.storage,
      session: adminSession(),
      now: FIXED_NOW,
    };

    const otherEvent = await createEvent(adminDeps, { name: "Other Event" });
    await createCandidate(adminDeps, {
      eventId: otherEvent.id,
      name: "Other Male",
      rollNo: "O-1",
      gender: "male",
      photo: photo(),
    });

    const featured = await createEvent(adminDeps, {
      name: "2026-2027 Fresher Welcome",
      startsAt: new Date("2026-12-01T14:00:00.000Z"),
      endsAt: new Date("2026-12-01T16:00:00.000Z"),
    });
    await setFeaturedEvent(adminDeps, { eventId: featured.id });

    const king = await createTitle(adminDeps, {
      eventId: featured.id,
      name: "King",
      gender: "male",
    });
    const queen = await createTitle(adminDeps, {
      eventId: featured.id,
      name: "Queen",
      gender: "female",
    });
    const mrPopular = await createTitle(adminDeps, {
      eventId: featured.id,
      name: "Mr. Popular",
      gender: "male",
    });

    await reorderTitles(adminDeps, {
      eventId: featured.id,
      orderedIds: [mrPopular.id, queen.id, king.id],
    });

    const alice = await createCandidate(
      { ...adminDeps, now: new Date("2026-12-01T12:00:01.000Z") },
      {
        eventId: featured.id,
        name: "Alice",
        rollNo: "1CS-1",
        gender: "female",
        photo: photo(),
      },
    );
    const bob = await createCandidate(
      { ...adminDeps, now: new Date("2026-12-01T12:00:02.000Z") },
      {
        eventId: featured.id,
        name: "Bob",
        rollNo: "1CS-2",
        gender: "male",
        photo: photo(),
      },
    );
    const charlie = await createCandidate(
      { ...adminDeps, now: new Date("2026-12-01T12:00:03.000Z") },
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

    // Ensure private/tally/internal keys are absent at every level of the DTO
    const eventKeys = Object.keys(view!);
    for (const forbidden of [
      "ballotCount",
      "voteCount",
      "voterIp",
      "remainingVotes",
      "remainingIpAllowance",
      "manualState",
      "hasOpenedVoting",
      "isFeatured",
      "createdAt",
      "updatedAt",
    ]) {
      expect(eventKeys).not.toContain(forbidden);
    }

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
    const adminDeps = {
      db: ctx.db,
      storage: ctx.storage,
      session: adminSession(),
      now: FIXED_NOW,
    };

    const featured = await createEvent(adminDeps, { name: "Male Only So Far" });
    await setFeaturedEvent(adminDeps, { eventId: featured.id });
    await createTitle(adminDeps, {
      eventId: featured.id,
      name: "King",
      gender: "male",
    });
    await createTitle(adminDeps, {
      eventId: featured.id,
      name: "Queen",
      gender: "female",
    });
    await createCandidate(adminDeps, {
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

  it("reflects draft, scheduled, open, and closed statuses dynamically including manual toggles", async () => {
    const adminDeps = {
      db: ctx.db,
      storage: ctx.storage,
      session: adminSession(),
      now: FIXED_NOW,
    };

    const draft = await createEvent(adminDeps, { name: "Draft Event" });
    await setFeaturedEvent(adminDeps, { eventId: draft.id });

    expect(
      (await getFeaturedEventPublicView({ db: ctx.db, now: FIXED_NOW }))
        ?.status,
    ).toBe("draft");

    const scheduled = await createEvent(adminDeps, {
      name: "Scheduled Event",
      startsAt: new Date("2026-12-01T13:00:00.000Z"),
      endsAt: new Date("2026-12-01T15:00:00.000Z"),
    });
    await setFeaturedEvent(adminDeps, { eventId: scheduled.id });

    expect(
      (
        await getFeaturedEventPublicView({
          db: ctx.db,
          now: new Date("2026-12-01T12:30:00.000Z"),
        })
      )?.status,
    ).toBe("scheduled");

    expect(
      (
        await getFeaturedEventPublicView({
          db: ctx.db,
          now: new Date("2026-12-01T13:30:00.000Z"),
        })
      )?.status,
    ).toBe("open");

    expect(
      (
        await getFeaturedEventPublicView({
          db: ctx.db,
          now: new Date("2026-12-01T15:00:00.000Z"),
        })
      )?.status,
    ).toBe("closed");

    // Manual override ON opens immediately even before startsAt
    await toggleEventVoting(adminDeps, {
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
    await toggleEventVoting(adminDeps, {
      id: scheduled.id,
      manualState: "closed",
    });
    expect(
      (
        await getFeaturedEventPublicView({
          db: ctx.db,
          now: new Date("2026-12-01T13:30:00.000Z"),
        })
      )?.status,
    ).toBe("closed");
  });
});
