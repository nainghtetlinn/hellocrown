import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ballots, candidates, events, titleChoices, titles } from "@/db/schema";
import {
  BallotError,
  MAX_BALLOTS_PER_IP,
  submitBallot,
} from "@/lib/ballots/service";
import {
  createEvent,
  getEventById,
  toggleEventVoting,
} from "@/lib/events/service";
import { adminSession, createTestContext, type TestContext } from "./harness";

const FIXED_NOW = new Date("2026-12-01T12:00:00.000Z");

describe("submitBallot", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({
      schemaName: "test_ballots",
      session: adminSession(),
      now: FIXED_NOW,
    });
  }, 45_000);

  beforeEach(async () => {
    await ctx.db.execute(sql`TRUNCATE TABLE events CASCADE`);
  });

  afterAll(async () => {
    await ctx?.close();
  });

  function adminDeps(now: Date = FIXED_NOW) {
    return {
      db: ctx.db,
      storage: ctx.storage,
      session: adminSession(),
      now,
    };
  }

  async function seedOpenEvent(options?: {
    withEmptyTitle?: boolean;
    startsAt?: Date | null;
    endsAt?: Date | null;
    manualOpen?: boolean;
  }) {
    return await ctx.db.transaction(async (tx) => {
      const [event] = await tx
        .insert(events)
        .values({
          name: "2026-2027 Fresher Welcome",
          startsAt: options?.startsAt ?? null,
          endsAt: options?.endsAt ?? null,
          manualState: options?.manualOpen === false ? null : "open",
          hasOpenedVoting: options?.manualOpen !== false,
          createdAt: FIXED_NOW,
          updatedAt: FIXED_NOW,
        })
        .returning();

      const [king, mrPopular, queen] = await tx
        .insert(titles)
        .values([
          { eventId: event.id, name: "King", gender: "male", sortOrder: 0 },
          {
            eventId: event.id,
            name: "Mr. Popular",
            gender: "male",
            sortOrder: 1,
          },
          { eventId: event.id, name: "Queen", gender: "female", sortOrder: 2 },
        ])
        .returning();

      const candidateValues: Array<typeof candidates.$inferInsert> = [
        {
          eventId: event.id,
          name: "Bob",
          rollNo: "1CS-1",
          gender: "male",
          photoKey: `events/${event.id}/bob.png`,
          photoUrl: `https://storage.test.local/${event.id}/bob.png`,
          createdAt: FIXED_NOW,
          updatedAt: FIXED_NOW,
        },
        {
          eventId: event.id,
          name: "Charlie",
          rollNo: "1CS-2",
          gender: "male",
          photoKey: `events/${event.id}/charlie.png`,
          photoUrl: `https://storage.test.local/${event.id}/charlie.png`,
          createdAt: FIXED_NOW,
          updatedAt: FIXED_NOW,
        },
      ];

      if (!options?.withEmptyTitle) {
        candidateValues.push({
          eventId: event.id,
          name: "Alice",
          rollNo: "1CS-3",
          gender: "female",
          photoKey: `events/${event.id}/alice.png`,
          photoUrl: `https://storage.test.local/${event.id}/alice.png`,
          createdAt: FIXED_NOW,
          updatedAt: FIXED_NOW,
        });
      }

      const insertedCandidates = await tx
        .insert(candidates)
        .values(candidateValues)
        .returning();

      const bob = insertedCandidates[0]!;
      const charlie = insertedCandidates[1]!;
      const alice = options?.withEmptyTitle
        ? null
        : (insertedCandidates[2] ?? null);

      return { event, king, mrPopular, queen, bob, charlie, alice };
    });
  }

  it("persists a complete Ballot allowing the same Candidate across compatible Titles and returns a per-Event HttpOnly cookie", async () => {
    const { event, king, mrPopular, queen, bob, alice } = await seedOpenEvent();

    const result = await submitBallot(
      {
        db: ctx.db,
        now: FIXED_NOW,
        clientIp: "203.0.113.10",
        hasVotedCookie: false,
      },
      {
        eventId: event.id,
        choices: [
          { titleId: king.id, candidateId: bob.id },
          { titleId: mrPopular.id, candidateId: bob.id },
          { titleId: queen.id, candidateId: alice!.id },
        ],
      },
    );

    expect(result.eventId).toBe(event.id);
    expect(result.submittedAt).toEqual(FIXED_NOW);
    expect(result.votedCookie.name).toBe(`hc_voted_${event.id}`);
    expect(result.votedCookie.options.httpOnly).toBe(true);
    expect(result.votedCookie.options.sameSite).toBe("lax");
    expect(result.votedCookie.options.path).toBe("/");

    const [savedBallot] = await ctx.db
      .select()
      .from(ballots)
      .where(eq(ballots.id, result.ballotId));
    expect(savedBallot?.voterIp).toBe("203.0.113.10");

    const savedChoices = await ctx.db
      .select()
      .from(titleChoices)
      .where(eq(titleChoices.ballotId, result.ballotId));
    expect(savedChoices).toHaveLength(3);
    expect(
      savedChoices.map((c) => ({
        titleId: c.titleId,
        candidateId: c.candidateId,
      })),
    ).toEqual(
      expect.arrayContaining([
        { titleId: king.id, candidateId: bob.id },
        { titleId: mrPopular.id, candidateId: bob.id },
        { titleId: queen.id, candidateId: alice!.id },
      ]),
    );
  });

  it("allows omitting Titles with zero eligible Candidates and latches hasOpenedVoting when opening via schedule", async () => {
    const startsAt = new Date("2026-12-01T11:00:00.000Z");
    const { event, king, mrPopular, bob, charlie } = await seedOpenEvent({
      withEmptyTitle: true,
      startsAt: new Date("2026-12-01T13:00:00.000Z"),
      manualOpen: false,
    });

    // Move startsAt into the past via SQL to simulate scheduled window opening with hasOpenedVoting=false
    await ctx.db
      .update(events)
      .set({ startsAt, hasOpenedVoting: false })
      .where(eq(events.id, event.id));

    const before = await getEventById(adminDeps(), { id: event.id });
    expect(before.hasOpenedVoting).toBe(false);
    expect(before.status).toBe("open");

    await submitBallot(
      {
        db: ctx.db,
        now: FIXED_NOW,
        clientIp: "203.0.113.20",
        hasVotedCookie: false,
      },
      {
        eventId: event.id,
        choices: [
          { titleId: king.id, candidateId: bob.id },
          { titleId: mrPopular.id, candidateId: charlie.id },
        ],
      },
    );

    const after = await getEventById(adminDeps(), { id: event.id });
    expect(after.hasOpenedVoting).toBe(true);
    expect(after.isRosterLocked).toBe(true);
  });

  it("rejects voting when the Event is draft, scheduled, or closed", async () => {
    const { event, king, mrPopular, queen, bob, alice } = await seedOpenEvent({
      startsAt: new Date("2026-12-01T14:00:00.000Z"),
      endsAt: new Date("2026-12-01T16:00:00.000Z"),
      manualOpen: false,
    });

    const choices = [
      { titleId: king.id, candidateId: bob.id },
      { titleId: mrPopular.id, candidateId: bob.id },
      { titleId: queen.id, candidateId: alice!.id },
    ];

    // scheduled
    await expect(
      submitBallot(
        {
          db: ctx.db,
          now: new Date("2026-12-01T12:00:00.000Z"),
          clientIp: "203.0.113.30",
        },
        { eventId: event.id, choices },
      ),
    ).rejects.toMatchObject({ code: "VOTING_CLOSED", status: 409 });

    // closed by endsAt
    await expect(
      submitBallot(
        {
          db: ctx.db,
          now: new Date("2026-12-01T16:00:00.000Z"),
          clientIp: "203.0.113.30",
        },
        { eventId: event.id, choices },
      ),
    ).rejects.toMatchObject({ code: "VOTING_CLOSED", status: 409 });

    // manually closed inside window
    await toggleEventVoting(adminDeps(), {
      id: event.id,
      manualState: "closed",
    });
    await expect(
      submitBallot(
        {
          db: ctx.db,
          now: new Date("2026-12-01T15:00:00.000Z"),
          clientIp: "203.0.113.30",
        },
        { eventId: event.id, choices },
      ),
    ).rejects.toMatchObject({ code: "VOTING_CLOSED", status: 409 });

    // draft event
    const draftEvent = await createEvent(adminDeps(), { name: "Draft" });
    await expect(
      submitBallot(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.30" },
        { eventId: draftEvent.id, choices: [] },
      ),
    ).rejects.toMatchObject({ code: "VOTING_CLOSED", status: 409 });
  });

  it("rejects repeat Ballot when the browser voted cookie is present", async () => {
    const { event, king, mrPopular, queen, bob, alice } = await seedOpenEvent();

    await expect(
      submitBallot(
        {
          db: ctx.db,
          now: FIXED_NOW,
          clientIp: "203.0.113.40",
          hasVotedCookie: true,
        },
        {
          eventId: event.id,
          choices: [
            { titleId: king.id, candidateId: bob.id },
            { titleId: mrPopular.id, candidateId: bob.id },
            { titleId: queen.id, candidateId: alice!.id },
          ],
        },
      ),
    ).rejects.toMatchObject({ code: "ALREADY_VOTED", status: 409 });

    const rows = await ctx.db
      .select()
      .from(ballots)
      .where(eq(ballots.eventId, event.id));
    expect(rows).toHaveLength(0);
  });

  it("rejects incomplete Ballots, duplicate titleIds, gender mismatches, and cross-event IDs", async () => {
    const { event, king, mrPopular, queen, bob, alice } = await seedOpenEvent();
    const other = await seedOpenEvent();

    // Missing required Title (queen)
    await expect(
      submitBallot(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.50" },
        {
          eventId: event.id,
          choices: [
            { titleId: king.id, candidateId: bob.id },
            { titleId: mrPopular.id, candidateId: bob.id },
          ],
        },
      ),
    ).rejects.toMatchObject({ code: "INCOMPLETE_BALLOT", status: 400 });

    // Duplicate titleId
    await expect(
      submitBallot(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.50" },
        {
          eventId: event.id,
          choices: [
            { titleId: king.id, candidateId: bob.id },
            { titleId: king.id, candidateId: bob.id },
            { titleId: mrPopular.id, candidateId: bob.id },
            { titleId: queen.id, candidateId: alice!.id },
          ],
        },
      ),
    ).rejects.toMatchObject({ code: "DUPLICATE_TITLE", status: 400 });

    // Gender mismatch (female candidate for male title)
    await expect(
      submitBallot(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.50" },
        {
          eventId: event.id,
          choices: [
            { titleId: king.id, candidateId: alice!.id },
            { titleId: mrPopular.id, candidateId: bob.id },
            { titleId: queen.id, candidateId: alice!.id },
          ],
        },
      ),
    ).rejects.toMatchObject({ code: "INVALID_CHOICE", status: 400 });

    // Cross-event candidateId
    await expect(
      submitBallot(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.50" },
        {
          eventId: event.id,
          choices: [
            { titleId: king.id, candidateId: other.bob.id },
            { titleId: mrPopular.id, candidateId: bob.id },
            { titleId: queen.id, candidateId: alice!.id },
          ],
        },
      ),
    ).rejects.toMatchObject({ code: "INVALID_CHOICE", status: 400 });

    // Cross-event titleId
    await expect(
      submitBallot(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.50" },
        {
          eventId: event.id,
          choices: [
            { titleId: other.king.id, candidateId: bob.id },
            { titleId: mrPopular.id, candidateId: bob.id },
            { titleId: queen.id, candidateId: alice!.id },
          ],
        },
      ),
    ).rejects.toMatchObject({ code: "INVALID_CHOICE", status: 400 });

    // Case-variant duplicate titleId
    await expect(
      submitBallot(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.50" },
        {
          eventId: event.id,
          choices: [
            { titleId: king.id.toUpperCase(), candidateId: bob.id },
            { titleId: king.id.toLowerCase(), candidateId: bob.id },
            { titleId: mrPopular.id, candidateId: bob.id },
            { titleId: queen.id, candidateId: alice!.id },
          ],
        },
      ),
    ).rejects.toMatchObject({ code: "DUPLICATE_TITLE", status: 400 });

    // Open event with zero votable Titles
    const emptyOpenEvent = await createEvent(adminDeps(), {
      name: "No Candidates Yet",
    });
    await toggleEventVoting(adminDeps(), {
      id: emptyOpenEvent.id,
      manualState: "open",
    });
    await expect(
      submitBallot(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.50" },
        { eventId: emptyOpenEvent.id, choices: [] },
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Invalid UUIDs
    await expect(
      submitBallot(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.50" },
        {
          eventId: "not-a-uuid",
          choices: [],
        },
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    const saved = await ctx.db
      .select()
      .from(ballots)
      .where(eq(ballots.eventId, event.id));
    expect(saved).toHaveLength(0);
  });

  it("enforces a hard cap of 3 Ballots per raw IP per Event (independent across IPs and Events) with a generic network-limit error", async () => {
    const first = await seedOpenEvent();
    const second = await seedOpenEvent();
    const sharedIp = "203.0.113.60";

    const firstChoices = [
      { titleId: first.king.id, candidateId: first.bob.id },
      { titleId: first.mrPopular.id, candidateId: first.charlie.id },
      { titleId: first.queen.id, candidateId: first.alice!.id },
    ];

    for (let i = 0; i < MAX_BALLOTS_PER_IP; i += 1) {
      await submitBallot(
        { db: ctx.db, now: FIXED_NOW, clientIp: sharedIp },
        { eventId: first.event.id, choices: firstChoices },
      );
    }

    // 4th attempt from the same IP (e.g. after clearing cookies) is rejected
    let rejected: unknown;
    try {
      await submitBallot(
        { db: ctx.db, now: FIXED_NOW, clientIp: sharedIp },
        { eventId: first.event.id, choices: firstChoices },
      );
    } catch (error) {
      rejected = error;
    }

    expect(rejected).toBeInstanceOf(BallotError);
    expect((rejected as BallotError).code).toBe("IP_LIMIT_REACHED");
    expect((rejected as BallotError).status).toBe(429);
    expect((rejected as BallotError).message).toMatch(/network/i);
    expect((rejected as BallotError).message).not.toMatch(/\b[0-3]\b/);

    // Different IP can still vote on the first event
    await submitBallot(
      { db: ctx.db, now: FIXED_NOW, clientIp: "198.51.100.7" },
      { eventId: first.event.id, choices: firstChoices },
    );

    // Same IP can still vote on a different event
    await submitBallot(
      { db: ctx.db, now: FIXED_NOW, clientIp: sharedIp },
      {
        eventId: second.event.id,
        choices: [
          { titleId: second.king.id, candidateId: second.bob.id },
          { titleId: second.mrPopular.id, candidateId: second.bob.id },
          { titleId: second.queen.id, candidateId: second.alice!.id },
        ],
      },
    );

    const firstEventBallots = await ctx.db
      .select()
      .from(ballots)
      .where(eq(ballots.eventId, first.event.id));
    expect(firstEventBallots).toHaveLength(4);
    expect(
      firstEventBallots.filter((b) => b.voterIp === sharedIp),
    ).toHaveLength(3);
  });

  it("serializes concurrent submissions racing at the 3-Ballot raw IP cap", async () => {
    const { event, king, mrPopular, queen, bob, alice } = await seedOpenEvent();
    const racingIp = "203.0.113.70";
    const choices = [
      { titleId: king.id, candidateId: bob.id },
      { titleId: mrPopular.id, candidateId: bob.id },
      { titleId: queen.id, candidateId: alice!.id },
    ];

    const outcomes = await Promise.allSettled(
      Array.from({ length: 6 }, () =>
        submitBallot(
          { db: ctx.db, now: FIXED_NOW, clientIp: racingIp },
          { eventId: event.id, choices },
        ),
      ),
    );

    const fulfilled = outcomes.filter((o) => o.status === "fulfilled");
    const rejected = outcomes.filter(
      (o): o is PromiseRejectedResult => o.status === "rejected",
    );

    expect(fulfilled).toHaveLength(MAX_BALLOTS_PER_IP);
    expect(rejected).toHaveLength(3);
    for (const item of rejected) {
      expect(item.reason).toBeInstanceOf(BallotError);
      expect((item.reason as BallotError).code).toBe("IP_LIMIT_REACHED");
    }

    const stored = await ctx.db
      .select()
      .from(ballots)
      .where(eq(ballots.eventId, event.id));
    expect(stored).toHaveLength(MAX_BALLOTS_PER_IP);
  });

  it("enforces unique (ballotId, titleId) and cascades deletions from events", async () => {
    const { event, king, mrPopular, queen, bob, alice } = await seedOpenEvent();

    const submitted = await submitBallot(
      { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.80" },
      {
        eventId: event.id,
        choices: [
          { titleId: king.id, candidateId: bob.id },
          { titleId: mrPopular.id, candidateId: bob.id },
          { titleId: queen.id, candidateId: alice!.id },
        ],
      },
    );

    // Direct DB unique constraint check
    await expect(
      ctx.db.insert(titleChoices).values({
        ballotId: submitted.ballotId,
        eventId: event.id,
        titleId: king.id,
        candidateId: bob.id,
      }),
    ).rejects.toThrow();

    // Cascade delete from events
    await ctx.db.delete(events).where(eq(events.id, event.id));

    expect(
      await ctx.db.select().from(ballots).where(eq(ballots.eventId, event.id)),
    ).toHaveLength(0);
    expect(
      await ctx.db
        .select()
        .from(titleChoices)
        .where(eq(titleChoices.eventId, event.id)),
    ).toHaveLength(0);
  });
});
