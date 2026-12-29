import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AuthError } from "@/lib/auth/admin-guard";
import { submitBallot } from "@/lib/ballots/service";
import { getEventResults } from "@/lib/events/results";
import {
  EventError,
  getEventById,
  getFeaturedEventPublicView,
  listEvents,
} from "@/lib/events/service";
import {
  adminSession,
  createTestContext,
  nonAdminSession,
  seedEventFixture,
  type TestContext,
} from "./harness";

const FIXED_NOW = new Date("2026-12-01T12:00:00.000Z");

describe("getEventResults", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({
      schemaName: "test_results",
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

  it("rejects unauthenticated and non-admin callers", async () => {
    const fakeId = "00000000-0000-4000-8000-000000000099";

    for (const [session, expectedCode, expectedStatus] of [
      [null, "UNAUTHORIZED", 401] as const,
      [nonAdminSession(), "FORBIDDEN", 403] as const,
    ]) {
      await expect(
        getEventResults({ db: ctx.db, session }, { eventId: fakeId }),
      ).rejects.toMatchObject({
        name: AuthError.name,
        code: expectedCode,
        status: expectedStatus,
      });
    }
  });

  it("returns NOT_FOUND for invalid or missing event IDs", async () => {
    await expect(
      getEventResults(
        { db: ctx.db, session: adminSession() },
        { eventId: "not-a-uuid" },
      ),
    ).rejects.toMatchObject({
      name: EventError.name,
      code: "NOT_FOUND",
      status: 404,
    });

    await expect(
      getEventResults(
        { db: ctx.db, session: adminSession() },
        { eventId: "00000000-0000-4000-8000-000000000099" },
      ),
    ).rejects.toMatchObject({
      name: EventError.name,
      code: "NOT_FOUND",
      status: 404,
    });
  });

  it("tallies each Title independently, shows zero-vote Candidates, and shares ranks for ties", async () => {
    const fixture = await seedEventFixture(ctx.db, {
      name: "2026-2027 Fresher Welcome",
      isFeatured: true,
      manualState: "open",
      hasOpenedVoting: true,
      now: FIXED_NOW,
      titles: [
        { name: "King", gender: "male" },
        { name: "Mr. Popular", gender: "male" },
        { name: "Queen", gender: "female" },
      ],
      candidates: [
        { name: "Bob", rollNo: "1CS-2", gender: "male" },
        { name: "Charlie", rollNo: "1CS-3", gender: "male" },
        { name: "Dave", rollNo: "1CS-4", gender: "male" },
        { name: "Alice", rollNo: "1CS-1", gender: "female" },
        { name: "Eve", rollNo: "1CS-5", gender: "female" },
      ],
    });

    const otherEvent = await seedEventFixture(ctx.db, {
      name: "Other Event",
      manualState: "open",
      hasOpenedVoting: true,
      now: FIXED_NOW,
      titles: [{ name: "King", gender: "male" }],
      candidates: [{ name: "Outsider", rollNo: "2CS-1", gender: "male" }],
    });

    const king = fixture.titles.find((t) => t.name === "King")!;
    const mrPopular = fixture.titles.find((t) => t.name === "Mr. Popular")!;
    const queen = fixture.titles.find((t) => t.name === "Queen")!;

    const bob = fixture.candidates.find((c) => c.name === "Bob")!;
    const charlie = fixture.candidates.find((c) => c.name === "Charlie")!;
    const dave = fixture.candidates.find((c) => c.name === "Dave")!;
    const alice = fixture.candidates.find((c) => c.name === "Alice")!;
    const eve = fixture.candidates.find((c) => c.name === "Eve")!;

    // Ballot in another event must never affect this event's tallies.
    await submitBallot(
      { db: ctx.db, now: FIXED_NOW, clientIp: "198.51.100.1" },
      {
        eventId: otherEvent.event.id,
        choices: [
          {
            titleId: otherEvent.titles[0].id,
            candidateId: otherEvent.candidates[0].id,
          },
        ],
      },
    );

    const ballotsToSubmit = [
      { ip: "203.0.113.1", king: bob.id, mrPop: charlie.id, queen: alice.id },
      { ip: "203.0.113.2", king: bob.id, mrPop: charlie.id, queen: alice.id },
      { ip: "203.0.113.3", king: bob.id, mrPop: charlie.id, queen: eve.id },
      { ip: "203.0.113.4", king: charlie.id, mrPop: bob.id, queen: eve.id },
    ];

    for (const ballot of ballotsToSubmit) {
      await submitBallot(
        { db: ctx.db, now: FIXED_NOW, clientIp: ballot.ip },
        {
          eventId: fixture.event.id,
          choices: [
            { titleId: king.id, candidateId: ballot.king },
            { titleId: mrPopular.id, candidateId: ballot.mrPop },
            { titleId: queen.id, candidateId: ballot.queen },
          ],
        },
      );
    }

    const results = await getEventResults(
      { db: ctx.db, session: adminSession() },
      { eventId: fixture.event.id },
    );

    expect(results.eventId).toBe(fixture.event.id);
    expect(results.totalBallots).toBe(4);
    expect(results.titles.map((t) => t.name)).toEqual([
      "King",
      "Mr. Popular",
      "Queen",
    ]);

    expect(results.titles[0].totalVotes).toBe(4);
    expect(
      results.titles[0].candidates.map((c) => ({
        id: c.candidateId,
        voteCount: c.voteCount,
        rank: c.rank,
        isTied: c.isTied,
      })),
    ).toEqual([
      { id: bob.id, voteCount: 3, rank: 1, isTied: false },
      { id: charlie.id, voteCount: 1, rank: 2, isTied: false },
      { id: dave.id, voteCount: 0, rank: 3, isTied: false },
    ]);

    expect(results.titles[1].totalVotes).toBe(4);
    expect(
      results.titles[1].candidates.map((c) => ({
        id: c.candidateId,
        voteCount: c.voteCount,
        rank: c.rank,
        isTied: c.isTied,
      })),
    ).toEqual([
      { id: charlie.id, voteCount: 3, rank: 1, isTied: false },
      { id: bob.id, voteCount: 1, rank: 2, isTied: false },
      { id: dave.id, voteCount: 0, rank: 3, isTied: false },
    ]);

    expect(results.titles[2].totalVotes).toBe(4);
    expect(
      results.titles[2].candidates.map((c) => ({
        id: c.candidateId,
        voteCount: c.voteCount,
        rank: c.rank,
        isTied: c.isTied,
      })),
    ).toEqual([
      { id: alice.id, voteCount: 2, rank: 1, isTied: true },
      { id: eve.id, voteCount: 2, rank: 1, isTied: true },
    ]);

    // Admin event list and detail also reflect accurate ballotCount.
    const [summaryById, listed] = await Promise.all([
      getEventById(
        { db: ctx.db, session: adminSession(), now: FIXED_NOW },
        { id: fixture.event.id },
      ),
      listEvents({ db: ctx.db, session: adminSession(), now: FIXED_NOW }),
    ]);
    expect(summaryById.ballotCount).toBe(4);
    expect(
      listed.find((event) => event.id === fixture.event.id)?.ballotCount,
    ).toBe(4);
    expect(
      listed.find((event) => event.id === otherEvent.event.id)?.ballotCount,
    ).toBe(1);

    // Public view remains strictly free of counts, rankings, or IP data.
    const publicView = await getFeaturedEventPublicView({
      db: ctx.db,
      now: FIXED_NOW,
    });
    expect(Object.keys(publicView!).sort()).toEqual([
      "endsAt",
      "id",
      "name",
      "serverNow",
      "startsAt",
      "status",
      "titles",
    ]);
    for (const title of publicView!.titles) {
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

  it("uses competition ranking (1, 2, 2, 4) for mid-table ties and shows zero votes before any ballot is cast", async () => {
    const fixture = await seedEventFixture(ctx.db, {
      name: "Tie Ranking Event",
      manualState: "open",
      hasOpenedVoting: true,
      now: FIXED_NOW,
      titles: [
        { name: "King", gender: "male" },
        { name: "Queen", gender: "female" },
      ],
      candidates: [
        { name: "Aaron", rollNo: "1CS-1", gender: "male" },
        { name: "Ben", rollNo: "1CS-2", gender: "male" },
        { name: "Carl", rollNo: "1CS-3", gender: "male" },
        { name: "Dan", rollNo: "1CS-4", gender: "male" },
      ],
    });

    const initial = await getEventResults(
      { db: ctx.db, session: adminSession() },
      { eventId: fixture.event.id },
    );

    expect(initial.totalBallots).toBe(0);
    expect(initial.titles[0].totalVotes).toBe(0);
    expect(
      initial.titles[0].candidates.map((c) => ({
        name: c.name,
        voteCount: c.voteCount,
        rank: c.rank,
        isTied: c.isTied,
      })),
    ).toEqual([
      { name: "Aaron", voteCount: 0, rank: 1, isTied: true },
      { name: "Ben", voteCount: 0, rank: 1, isTied: true },
      { name: "Carl", voteCount: 0, rank: 1, isTied: true },
      { name: "Dan", voteCount: 0, rank: 1, isTied: true },
    ]);
    // Title with zero eligible candidates renders empty.
    expect(initial.titles[1].candidates).toEqual([]);
    expect(initial.titles[1].totalVotes).toBe(0);

    const king = fixture.titles[0];
    const [aaron, ben, carl] = fixture.candidates;

    for (const [ip, candidateId] of [
      ["203.0.113.10", aaron.id],
      ["203.0.113.11", aaron.id],
      ["203.0.113.12", aaron.id],
      ["203.0.113.13", ben.id],
      ["203.0.113.14", carl.id],
    ] as const) {
      await submitBallot(
        { db: ctx.db, now: FIXED_NOW, clientIp: ip },
        {
          eventId: fixture.event.id,
          choices: [{ titleId: king.id, candidateId }],
        },
      );
    }

    const updated = await getEventResults(
      { db: ctx.db, session: adminSession() },
      { eventId: fixture.event.id },
    );

    expect(updated.totalBallots).toBe(5);
    expect(
      updated.titles[0].candidates.map((c) => ({
        name: c.name,
        voteCount: c.voteCount,
        rank: c.rank,
        isTied: c.isTied,
      })),
    ).toEqual([
      { name: "Aaron", voteCount: 3, rank: 1, isTied: false },
      { name: "Ben", voteCount: 1, rank: 2, isTied: true },
      { name: "Carl", voteCount: 1, rank: 2, isTied: true },
      { name: "Dan", voteCount: 0, rank: 4, isTied: false },
    ]);
  });

  it("handles uppercase event IDs cleanly", async () => {
    const fixture = await seedEventFixture(ctx.db, {
      name: "Case Normalization",
      now: FIXED_NOW,
      titles: [{ name: "King", gender: "male" }],
      candidates: [{ name: "Solo", rollNo: "1CS-1", gender: "male" }],
    });

    const results = await getEventResults(
      { db: ctx.db, session: adminSession() },
      { eventId: fixture.event.id.toUpperCase() },
    );

    expect(results.eventId).toBe(fixture.event.id);
    expect(results.titles[0].candidates).toHaveLength(1);
    expect(results.titles[0].candidates[0]).toMatchObject({
      name: "Solo",
      voteCount: 0,
      rank: 1,
      isTied: false,
    });
  });
});
