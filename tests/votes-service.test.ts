import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { events, titleChoices, votes } from "@/db/schema";
import { createCandidate, deleteCandidate } from "@/lib/candidates/service";
import {
  createEvent,
  getEventById,
  toggleEventVoting,
} from "@/lib/events/service";
import { createTitle, deleteTitle } from "@/lib/titles/service";
import { MAX_VOTES_PER_IP, submitVote, VoteError } from "@/lib/votes/service";
import {
  adminSession,
  createTestContext,
  seedEventFixture,
  type TestContext,
} from "./harness";

const FIXED_NOW = new Date("2026-12-01T12:00:00.000Z");

describe("submitVote", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({
      schemaName: "test_votes",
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
    const seededCandidates: Array<{
      name: string;
      rollNo: string;
      gender: "male" | "female";
    }> = [
      { name: "Bob", rollNo: "1CS-1", gender: "male" },
      { name: "Charlie", rollNo: "1CS-2", gender: "male" },
    ];
    if (!options?.withEmptyTitle) {
      seededCandidates.push({
        name: "Alice",
        rollNo: "1CS-3",
        gender: "female",
      });
    }

    const seeded = await seedEventFixture(ctx.db, {
      startsAt: options?.startsAt ?? null,
      endsAt: options?.endsAt ?? null,
      manualState: options?.manualOpen === false ? null : "open",
      now: FIXED_NOW,
      titles: [
        { name: "King", gender: "male" },
        { name: "Mr. Popular", gender: "male" },
        { name: "Queen", gender: "female" },
      ],
      candidates: seededCandidates,
    });

    const [king, mrPopular, queen] = seeded.titles;
    const [bob, charlie] = seeded.candidates;
    const alice = options?.withEmptyTitle
      ? null
      : (seeded.candidates[2] ?? null);

    return { event: seeded.event, king, mrPopular, queen, bob, charlie, alice };
  }

  it("persists a complete Vote allowing the same Candidate across compatible Titles and returns a per-Event HttpOnly cookie", async () => {
    const { event, king, mrPopular, queen, bob, alice } = await seedOpenEvent();

    const result = await submitVote(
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

    const [savedVote] = await ctx.db
      .select()
      .from(votes)
      .where(eq(votes.id, result.voteId));
    expect(savedVote?.voterIp).toBe("203.0.113.10");

    const savedChoices = await ctx.db
      .select()
      .from(titleChoices)
      .where(eq(titleChoices.voteId, result.voteId));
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

  it("allows omitting Titles with zero eligible Candidates when opening via schedule", async () => {
    const startsAt = new Date("2026-12-01T11:00:00.000Z");
    const { event, king, mrPopular, bob, charlie } = await seedOpenEvent({
      withEmptyTitle: true,
      startsAt: new Date("2026-12-01T13:00:00.000Z"),
      manualOpen: false,
    });

    await ctx.db
      .update(events)
      .set({ startsAt })
      .where(eq(events.id, event.id));

    const before = await getEventById(adminDeps(), { id: event.id });
    expect(before.status).toBe("open");
    expect(before.isRosterLocked).toBe(true);

    await submitVote(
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
    expect(after.voteCount).toBe(1);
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
      submitVote(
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
      submitVote(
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
      submitVote(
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
      submitVote(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.30" },
        { eventId: draftEvent.id, choices: [] },
      ),
    ).rejects.toMatchObject({ code: "VOTING_CLOSED", status: 409 });
  });

  it("rejects repeat Vote when the browser voted cookie is present", async () => {
    const { event, king, mrPopular, queen, bob, alice } = await seedOpenEvent();

    await expect(
      submitVote(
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
      .from(votes)
      .where(eq(votes.eventId, event.id));
    expect(rows).toHaveLength(0);
  });

  it("rejects incomplete Votes, duplicate titleIds, gender mismatches, and cross-event IDs", async () => {
    const { event, king, mrPopular, queen, bob, alice } = await seedOpenEvent();
    const other = await seedOpenEvent();

    // Missing required Title (queen)
    await expect(
      submitVote(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.50" },
        {
          eventId: event.id,
          choices: [
            { titleId: king.id, candidateId: bob.id },
            { titleId: mrPopular.id, candidateId: bob.id },
          ],
        },
      ),
    ).rejects.toMatchObject({ code: "INCOMPLETE_VOTE", status: 400 });

    // Duplicate titleId
    await expect(
      submitVote(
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
      submitVote(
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
      submitVote(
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
      submitVote(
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
      submitVote(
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
      submitVote(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.50" },
        { eventId: emptyOpenEvent.id, choices: [] },
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Invalid UUIDs
    await expect(
      submitVote(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.50" },
        {
          eventId: "not-a-uuid",
          choices: [],
        },
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    const saved = await ctx.db
      .select()
      .from(votes)
      .where(eq(votes.eventId, event.id));
    expect(saved).toHaveLength(0);
  });

  it("enforces a hard cap of 3 Votes per raw IP per Event (independent across IPs and Events) with a generic network-limit error", async () => {
    const first = await seedOpenEvent();
    const second = await seedOpenEvent();
    const sharedIp = "203.0.113.60";

    const firstChoices = [
      { titleId: first.king.id, candidateId: first.bob.id },
      { titleId: first.mrPopular.id, candidateId: first.charlie.id },
      { titleId: first.queen.id, candidateId: first.alice!.id },
    ];

    for (let i = 0; i < MAX_VOTES_PER_IP; i += 1) {
      await submitVote(
        { db: ctx.db, now: FIXED_NOW, clientIp: sharedIp },
        { eventId: first.event.id, choices: firstChoices },
      );
    }

    // 4th attempt from the same IP (e.g. after clearing cookies) is rejected
    let rejected: unknown;
    try {
      await submitVote(
        { db: ctx.db, now: FIXED_NOW, clientIp: sharedIp },
        { eventId: first.event.id, choices: firstChoices },
      );
    } catch (error) {
      rejected = error;
    }

    expect(rejected).toBeInstanceOf(VoteError);
    expect((rejected as VoteError).code).toBe("IP_LIMIT_REACHED");
    expect((rejected as VoteError).status).toBe(429);
    expect((rejected as VoteError).message).toMatch(/network/i);
    expect((rejected as VoteError).message).not.toMatch(/\b[0-3]\b/);

    // Different IP can still vote on the first event
    await submitVote(
      { db: ctx.db, now: FIXED_NOW, clientIp: "198.51.100.7" },
      { eventId: first.event.id, choices: firstChoices },
    );

    // Same IP can still vote on a different event
    await submitVote(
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

    const firstEventVotes = await ctx.db
      .select()
      .from(votes)
      .where(eq(votes.eventId, first.event.id));
    expect(firstEventVotes).toHaveLength(4);
    expect(
      firstEventVotes.filter((vote) => vote.voterIp === sharedIp),
    ).toHaveLength(3);
  });

  it("serializes concurrent submissions racing at the 3-Vote raw IP cap", async () => {
    const { event, king, mrPopular, queen, bob, alice } = await seedOpenEvent();
    const racingIp = "203.0.113.70";
    const choices = [
      { titleId: king.id, candidateId: bob.id },
      { titleId: mrPopular.id, candidateId: bob.id },
      { titleId: queen.id, candidateId: alice!.id },
    ];

    const outcomes = await Promise.allSettled(
      Array.from({ length: 6 }, () =>
        submitVote(
          { db: ctx.db, now: FIXED_NOW, clientIp: racingIp },
          { eventId: event.id, choices },
        ),
      ),
    );

    const fulfilled = outcomes.filter((o) => o.status === "fulfilled");
    const rejected = outcomes.filter(
      (o): o is PromiseRejectedResult => o.status === "rejected",
    );

    expect(fulfilled).toHaveLength(MAX_VOTES_PER_IP);
    expect(rejected).toHaveLength(3);
    for (const item of rejected) {
      expect(item.reason).toBeInstanceOf(VoteError);
      expect((item.reason as VoteError).code).toBe("IP_LIMIT_REACHED");
    }

    const stored = await ctx.db
      .select()
      .from(votes)
      .where(eq(votes.eventId, event.id));
    expect(stored).toHaveLength(MAX_VOTES_PER_IP);
  });

  it("enforces unique (voteId, titleId) and cascades deletions from events", async () => {
    const { event, king, mrPopular, queen, bob, alice } = await seedOpenEvent();

    const submitted = await submitVote(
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
        voteId: submitted.voteId,
        eventId: event.id,
        titleId: king.id,
        candidateId: bob.id,
      }),
    ).rejects.toThrow();

    // Cascade delete from events
    await ctx.db.delete(events).where(eq(events.id, event.id));

    expect(
      await ctx.db.select().from(votes).where(eq(votes.eventId, event.id)),
    ).toHaveLength(0);
    expect(
      await ctx.db
        .select()
        .from(titleChoices)
        .where(eq(titleChoices.eventId, event.id)),
    ).toHaveLength(0);
  });

  it("still enforces the 3-Vote per-IP cap when prior Votes are left with zero Title Choices after deleting a Title", async () => {
    const seeded = await seedEventFixture(ctx.db, {
      name: "IP Cap Retention Event",
      manualState: "open",
      now: FIXED_NOW,
      titles: [{ name: "King", gender: "male" }],
      candidates: [{ name: "Bob", rollNo: "1CS-1", gender: "male" }],
    });
    const [king] = seeded.titles;
    const [bob] = seeded.candidates;
    const sharedIp = "203.0.113.90";

    for (let i = 0; i < MAX_VOTES_PER_IP; i += 1) {
      await submitVote(
        { db: ctx.db, now: FIXED_NOW, clientIp: sharedIp },
        {
          eventId: seeded.event.id,
          choices: [{ titleId: king.id, candidateId: bob.id }],
        },
      );
    }

    await toggleEventVoting(adminDeps(), {
      id: seeded.event.id,
      manualState: "closed",
    });
    await deleteTitle(adminDeps(), { eventId: seeded.event.id, id: king.id });

    // Confirm all 3 parent Vote rows remain with 0 Title Choices
    expect(
      await ctx.db
        .select()
        .from(votes)
        .where(eq(votes.eventId, seeded.event.id)),
    ).toHaveLength(MAX_VOTES_PER_IP);
    expect(
      await ctx.db
        .select()
        .from(titleChoices)
        .where(eq(titleChoices.eventId, seeded.event.id)),
    ).toHaveLength(0);

    const prince = await createTitle(adminDeps(), {
      eventId: seeded.event.id,
      name: "Prince",
      gender: "male",
    });
    await toggleEventVoting(adminDeps(), {
      id: seeded.event.id,
      manualState: "open",
    });

    await expect(
      submitVote(
        { db: ctx.db, now: FIXED_NOW, clientIp: sharedIp },
        {
          eventId: seeded.event.id,
          choices: [{ titleId: prince.id, candidateId: bob.id }],
        },
      ),
    ).rejects.toMatchObject({ code: "IP_LIMIT_REACHED", status: 429 });

    // Different IP can still vote on the new Title
    await submitVote(
      { db: ctx.db, now: FIXED_NOW, clientIp: "198.51.100.9" },
      {
        eventId: seeded.event.id,
        choices: [{ titleId: prince.id, candidateId: bob.id }],
      },
    );
    expect(
      (await getEventById(adminDeps(), { id: seeded.event.id })).voteCount,
    ).toBe(MAX_VOTES_PER_IP + 1);
  });

  it("rejects stale Voter submissions with INCOMPLETE_VOTE or INVALID_CHOICE after a close -> edit -> reopen cycle", async () => {
    const seeded = await seedEventFixture(ctx.db, {
      name: "Stale Roster Event",
      manualState: "open",
      now: FIXED_NOW,
      titles: [{ name: "King", gender: "male" }],
      candidates: [{ name: "Bob", rollNo: "1CS-1", gender: "male" }],
    });
    const [king] = seeded.titles;
    const [bob] = seeded.candidates;

    // Close -> add a new Title -> reopen
    await toggleEventVoting(adminDeps(), {
      id: seeded.event.id,
      manualState: "closed",
    });
    const mrPopular = await createTitle(adminDeps(), {
      eventId: seeded.event.id,
      name: "Mr. Popular",
      gender: "male",
    });
    await toggleEventVoting(adminDeps(), {
      id: seeded.event.id,
      manualState: "open",
    });

    // Stale Vote missing the newly added Title -> INCOMPLETE_VOTE
    await expect(
      submitVote(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.95" },
        {
          eventId: seeded.event.id,
          choices: [{ titleId: king.id, candidateId: bob.id }],
        },
      ),
    ).rejects.toMatchObject({ code: "INCOMPLETE_VOTE", status: 400 });

    // Close -> remove Bob and add Charlie -> reopen
    await toggleEventVoting(adminDeps(), {
      id: seeded.event.id,
      manualState: "closed",
    });
    const charlie = await createCandidate(adminDeps(), {
      eventId: seeded.event.id,
      name: "Charlie",
      rollNo: "1CS-2",
      gender: "male",
      photo: {
        body: new Uint8Array([
          0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00,
          0x0d,
        ]),
        contentType: "image/png",
      },
    });
    await deleteCandidate(adminDeps(), {
      eventId: seeded.event.id,
      id: bob.id,
    });
    await toggleEventVoting(adminDeps(), {
      id: seeded.event.id,
      manualState: "open",
    });

    // Stale Vote referencing the deleted Candidate -> INVALID_CHOICE
    await expect(
      submitVote(
        { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.95" },
        {
          eventId: seeded.event.id,
          choices: [
            { titleId: king.id, candidateId: bob.id },
            { titleId: mrPopular.id, candidateId: charlie.id },
          ],
        },
      ),
    ).rejects.toMatchObject({ code: "INVALID_CHOICE", status: 400 });

    // Submitting with the refreshed roster succeeds
    await submitVote(
      { db: ctx.db, now: FIXED_NOW, clientIp: "203.0.113.95" },
      {
        eventId: seeded.event.id,
        choices: [
          { titleId: king.id, candidateId: charlie.id },
          { titleId: mrPopular.id, candidateId: charlie.id },
        ],
      },
    );
    expect(
      (await getEventById(adminDeps(), { id: seeded.event.id })).voteCount,
    ).toBe(1);
  });
});
