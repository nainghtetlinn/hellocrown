import { asc, count, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { candidates, events, titleChoices, titles, votes } from "@/db/schema";
import { requireAdmin, type SessionInfo } from "@/lib/auth/admin-guard";
import type { Gender } from "@/lib/titles/constants";
import { normalizeUuid } from "@/lib/uuid";
import { EventError, groupCandidatesByGender } from "./service";

export type EventResultsDeps = {
  db: Database;
  session: SessionInfo;
};

export type CandidateTallyInput = {
  candidateId: string;
  name: string;
  rollNo: string;
  photoUrl: string;
  voteCount: number;
};

export type CandidateTally = CandidateTallyInput & {
  rank: number;
  isTied: boolean;
};

export type TitleTally = {
  titleId: string;
  name: string;
  gender: Gender;
  sortOrder: number;
  totalTitleChoices: number;
  candidates: CandidateTally[];
};

export type AdminEventResults = {
  eventId: string;
  totalVotes: number;
  titles: TitleTally[];
};

export function rankTitleCandidates(
  entries: CandidateTallyInput[],
): CandidateTally[] {
  const sorted = [...entries].sort((a, b) => {
    if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
    const nameCompare = a.name.localeCompare(b.name);
    if (nameCompare !== 0) return nameCompare;
    const rollCompare = a.rollNo.localeCompare(b.rollNo);
    if (rollCompare !== 0) return rollCompare;
    return a.candidateId.localeCompare(b.candidateId);
  });

  const voteFrequency = new Map<number, number>();
  for (const entry of sorted) {
    voteFrequency.set(
      entry.voteCount,
      (voteFrequency.get(entry.voteCount) ?? 0) + 1,
    );
  }

  let currentRank = 0;
  let previousCount: number | null = null;

  return sorted.map((entry, index) => {
    if (previousCount === null || entry.voteCount !== previousCount) {
      currentRank = index + 1;
      previousCount = entry.voteCount;
    }

    return {
      ...entry,
      rank: currentRank,
      isTied: (voteFrequency.get(entry.voteCount) ?? 0) > 1,
    };
  });
}

export async function getEventResults(
  deps: EventResultsDeps,
  input: { eventId: string },
): Promise<AdminEventResults> {
  requireAdmin(deps.session);

  const eventId = normalizeUuid(input.eventId);
  if (!eventId) {
    throw new EventError("NOT_FOUND", "Event not found");
  }

  const [eventRow] = await deps.db
    .select({ id: events.id })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);

  if (!eventRow) {
    throw new EventError("NOT_FOUND", "Event not found");
  }

  const [voteCountRows, titleRows, candidateRows, tallyRows] =
    await Promise.all([
      deps.db
        .select({ totalVotes: count(votes.id) })
        .from(votes)
        .where(eq(votes.eventId, eventRow.id)),
      deps.db
        .select({
          id: titles.id,
          name: titles.name,
          gender: titles.gender,
          sortOrder: titles.sortOrder,
        })
        .from(titles)
        .where(eq(titles.eventId, eventRow.id))
        .orderBy(asc(titles.sortOrder), asc(titles.id)),
      deps.db
        .select({
          id: candidates.id,
          name: candidates.name,
          rollNo: candidates.rollNo,
          gender: candidates.gender,
          photoUrl: candidates.photoUrl,
        })
        .from(candidates)
        .where(eq(candidates.eventId, eventRow.id)),
      deps.db
        .select({
          titleId: titleChoices.titleId,
          candidateId: titleChoices.candidateId,
          voteCount: count(titleChoices.id),
        })
        .from(titleChoices)
        .where(eq(titleChoices.eventId, eventRow.id))
        .groupBy(titleChoices.titleId, titleChoices.candidateId),
    ]);

  const votesByTitle = new Map<string, Map<string, number>>();
  for (const row of tallyRows) {
    let byCandidate = votesByTitle.get(row.titleId);
    if (!byCandidate) {
      byCandidate = new Map<string, number>();
      votesByTitle.set(row.titleId, byCandidate);
    }
    byCandidate.set(row.candidateId, Number(row.voteCount));
  }

  const candidatesByGender = groupCandidatesByGender(candidateRows);

  const titleTallies: TitleTally[] = titleRows.map((title) => {
    const countsForTitle = votesByTitle.get(title.id);
    const eligible = candidatesByGender[title.gender];
    const entries: CandidateTallyInput[] = eligible.map((candidate) => ({
      candidateId: candidate.id,
      name: candidate.name,
      rollNo: candidate.rollNo,
      photoUrl: candidate.photoUrl,
      voteCount: countsForTitle?.get(candidate.id) ?? 0,
    }));

    const ranked = rankTitleCandidates(entries);
    const totalTitleChoices = ranked.reduce(
      (sum, entry) => sum + entry.voteCount,
      0,
    );

    return {
      titleId: title.id,
      name: title.name,
      gender: title.gender,
      sortOrder: title.sortOrder,
      totalTitleChoices,
      candidates: ranked,
    };
  });

  return {
    eventId: eventRow.id,
    totalVotes: Number(voteCountRows[0]?.totalVotes ?? 0),
    titles: titleTallies,
  };
}
