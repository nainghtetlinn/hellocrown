import { and, count, eq, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { candidates, events, titleChoices, titles, votes } from "@/db/schema";
import { resolveEventStatus } from "@/lib/events/state-machine";
import type { Gender } from "@/lib/titles/constants";
import { normalizeUuid as parseUuid } from "@/lib/uuid";
import { buildVotedCookie, type VotedCookie } from "./cookie";
import { UNKNOWN_CLIENT_IP } from "./ip";

export const MAX_VOTES_PER_IP = 3;

export type VoteChoiceInput = {
  titleId: string;
  candidateId: string;
};

export type SubmitVoteInput = {
  eventId: string;
  choices: VoteChoiceInput[];
};

export type SubmitVoteDeps = {
  db: Database;
  now?: Date;
  clientIp: string;
  hasVotedCookie?: boolean;
};

export type SubmitVoteResult = {
  voteId: string;
  eventId: string;
  submittedAt: Date;
  votedCookie: VotedCookie;
};

export type VoteErrorCode =
  | "ALREADY_VOTED"
  | "VOTING_CLOSED"
  | "IP_LIMIT_REACHED"
  | "INCOMPLETE_VOTE"
  | "DUPLICATE_TITLE"
  | "INVALID_CHOICE"
  | "NOT_FOUND"
  | "VALIDATION_ERROR";

export class VoteError extends Error {
  readonly code: VoteErrorCode;
  readonly status: 400 | 404 | 409 | 429;

  constructor(code: VoteErrorCode, message: string) {
    super(message);
    this.name = "VoteError";
    this.code = code;
    this.status =
      code === "NOT_FOUND"
        ? 404
        : code === "ALREADY_VOTED" || code === "VOTING_CLOSED"
          ? 409
          : code === "IP_LIMIT_REACHED"
            ? 429
            : 400;
  }
}

function normalizeVoterIp(rawIp: string): string {
  const trimmed = rawIp.trim();
  return trimmed.length > 0 ? trimmed : UNKNOWN_CLIENT_IP;
}

function normalizeUuid(
  id: unknown,
  code: VoteErrorCode,
  message: string,
): string {
  const normalized = parseUuid(id);
  if (!normalized) {
    throw new VoteError(code, message);
  }
  return normalized;
}

export async function submitVote(
  deps: SubmitVoteDeps,
  input: SubmitVoteInput,
): Promise<SubmitVoteResult> {
  if (deps.hasVotedCookie) {
    throw new VoteError(
      "ALREADY_VOTED",
      "Thank you, you've already voted in this event.",
    );
  }

  const eventId = normalizeUuid(input.eventId, "NOT_FOUND", "Event not found");

  if (!Array.isArray(input.choices)) {
    throw new VoteError(
      "VALIDATION_ERROR",
      "Vote choices must be provided as a list.",
    );
  }

  const seenTitleIds = new Set<string>();
  const normalizedChoices: VoteChoiceInput[] = [];
  for (const choice of input.choices) {
    if (!choice || typeof choice !== "object") {
      throw new VoteError("INVALID_CHOICE", "Invalid title choice.");
    }
    const titleId = normalizeUuid(
      choice.titleId,
      "INVALID_CHOICE",
      "Invalid title selection.",
    );
    const candidateId = normalizeUuid(
      choice.candidateId,
      "INVALID_CHOICE",
      "Invalid candidate selection.",
    );
    if (seenTitleIds.has(titleId)) {
      throw new VoteError(
        "DUPLICATE_TITLE",
        "Each title can only have one selected candidate.",
      );
    }
    seenTitleIds.add(titleId);
    normalizedChoices.push({ titleId, candidateId });
  }

  const voterIp = normalizeVoterIp(deps.clientIp);
  const now = deps.now ?? new Date();

  const saved = await deps.db.transaction(async (tx) => {
    const [event] = await tx
      .select()
      .from(events)
      .where(eq(events.id, eventId))
      .for("update")
      .limit(1);

    if (!event) {
      throw new VoteError("NOT_FOUND", "Event not found");
    }

    const status = resolveEventStatus(
      {
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        manualState: event.manualState,
      },
      now,
    );

    if (status !== "open") {
      throw new VoteError(
        "VOTING_CLOSED",
        status === "scheduled"
          ? "Voting has not opened yet for this event."
          : "Voting is closed and no longer accepting votes.",
      );
    }

    const [eventTitles, eventCandidates] = await Promise.all([
      tx
        .select({
          id: titles.id,
          name: titles.name,
          gender: titles.gender,
        })
        .from(titles)
        .where(eq(titles.eventId, event.id)),
      tx
        .select({
          id: candidates.id,
          gender: candidates.gender,
        })
        .from(candidates)
        .where(eq(candidates.eventId, event.id)),
    ]);

    const titleById = new Map(eventTitles.map((row) => [row.id, row]));
    const candidateById = new Map(eventCandidates.map((row) => [row.id, row]));

    const hasCandidateOfGender: Record<Gender, boolean> = {
      male: false,
      female: false,
    };
    for (const candidate of eventCandidates) {
      hasCandidateOfGender[candidate.gender] = true;
    }

    const votableTitles = eventTitles.filter(
      (title) => hasCandidateOfGender[title.gender],
    );

    if (votableTitles.length === 0) {
      throw new VoteError(
        "VALIDATION_ERROR",
        "No titles with eligible candidates are available for voting.",
      );
    }

    for (const choice of normalizedChoices) {
      const title = titleById.get(choice.titleId);
      if (!title) {
        throw new VoteError(
          "INVALID_CHOICE",
          "One or more selected titles do not belong to this event.",
        );
      }

      const candidate = candidateById.get(choice.candidateId);
      if (!candidate) {
        throw new VoteError(
          "INVALID_CHOICE",
          "One or more selected candidates do not belong to this event.",
        );
      }

      if (candidate.gender !== title.gender) {
        throw new VoteError(
          "INVALID_CHOICE",
          `Selected candidate is not eligible for "${title.name}".`,
        );
      }
    }

    const missingTitles = votableTitles.filter(
      (title) => !seenTitleIds.has(title.id),
    );
    if (missingTitles.length > 0) {
      throw new VoteError(
        "INCOMPLETE_VOTE",
        "Please select a candidate for every available title before submitting.",
      );
    }

    const lockKey = `hellocrown:vote:${event.id}:${voterIp}`;
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`,
    );

    const [ipCountRow] = await tx
      .select({ voteCount: count(votes.id) })
      .from(votes)
      .where(and(eq(votes.eventId, event.id), eq(votes.voterIp, voterIp)));

    if (Number(ipCountRow?.voteCount ?? 0) >= MAX_VOTES_PER_IP) {
      throw new VoteError(
        "IP_LIMIT_REACHED",
        "This network has reached the voting limit for this event.",
      );
    }

    const [insertedVote] = await tx
      .insert(votes)
      .values({
        eventId: event.id,
        voterIp,
        submittedAt: now,
      })
      .returning();

    await tx.insert(titleChoices).values(
      normalizedChoices.map((choice) => ({
        voteId: insertedVote.id,
        eventId: event.id,
        titleId: choice.titleId,
        candidateId: choice.candidateId,
      })),
    );

    if (!event.hasOpenedVoting) {
      await tx
        .update(events)
        .set({ hasOpenedVoting: true, updatedAt: now })
        .where(eq(events.id, event.id));
    }

    return insertedVote;
  });

  return {
    voteId: saved.id,
    eventId: saved.eventId,
    submittedAt: saved.submittedAt,
    votedCookie: buildVotedCookie(saved.eventId),
  };
}
