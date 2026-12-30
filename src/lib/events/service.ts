import { asc, count, desc, eq, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { candidates, type EventRow, events, titles, votes } from "@/db/schema";
import { requireAdmin, type SessionInfo } from "@/lib/auth/admin-guard";
import { deleteStorageObjectsBestEffort } from "@/lib/storage/cleanup";
import type { ObjectStorage } from "@/lib/storage/types";
import { type Gender, isValidGender } from "@/lib/titles/constants";
import { normalizeUuid } from "@/lib/uuid";
import {
  type EventManualState,
  type EventStatus,
  isRosterLocked,
  resolveEventStatus,
  resolveVotingStatus,
} from "./state-machine";

export type EventDeps = {
  db: Database;
  session: SessionInfo;
  now?: Date;
};

export type PublicEventDeps = {
  db: Database;
  now?: Date;
};

export type AdminEventSummary = {
  id: string;
  name: string;
  isFeatured: boolean;
  isOpen: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  manualState: EventManualState;
  status: EventStatus;
  isRosterLocked: boolean;
  candidateCount: number;
  titleCount: number;
  voteCount: number;
  createdAt: Date;
  updatedAt: Date;
};

export type PublicCandidate = {
  id: string;
  name: string;
  rollNo: string;
  photoUrl: string;
};

export type PublicTitle = {
  id: string;
  name: string;
  gender: Gender;
  sortOrder: number;
  candidates: PublicCandidate[];
};

export type FeaturedEventPublicView = {
  id: string;
  name: string;
  startsAt: Date | null;
  endsAt: Date | null;
  status: EventStatus;
  serverNow: Date;
  titles: PublicTitle[];
};

export class EventError extends Error {
  readonly code: "VALIDATION_ERROR" | "NOT_FOUND";
  readonly status: 400 | 404;

  constructor(code: "VALIDATION_ERROR" | "NOT_FOUND", message: string) {
    super(message);
    this.name = "EventError";
    this.code = code;
    this.status = code === "NOT_FOUND" ? 404 : 400;
  }
}

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw new EventError("VALIDATION_ERROR", "Event name is required");
  }
  return trimmed;
}

function assertValidDate(value: Date | null, fieldLabel: string): Date | null {
  if (value === null) return null;
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new EventError(
      "VALIDATION_ERROR",
      `${fieldLabel} must be a valid date`,
    );
  }
  return value;
}

function assertValidWindow(startsAt: Date | null, endsAt: Date | null): void {
  if (startsAt !== null && endsAt !== null && endsAt <= startsAt) {
    throw new EventError(
      "VALIDATION_ERROR",
      "End time must be after start time",
    );
  }
}

function assertValidFutureEndTime(
  value: Date | null | undefined,
  now: Date,
): Date | null {
  if (value === null || value === undefined) return null;
  const parsed = assertValidDate(value, "End time");
  if (parsed !== null && parsed <= now) {
    throw new EventError("VALIDATION_ERROR", "End time must be in the future");
  }
  return parsed;
}

function assertValidEventId(id: string): void {
  if (!normalizeUuid(id)) {
    throw new EventError("NOT_FOUND", "Event not found");
  }
}

export function toAdminEventSummary(
  row: EventRow,
  now: Date,
  counts: {
    candidateCount?: number;
    titleCount?: number;
    voteCount?: number;
  } = {},
): AdminEventSummary {
  const candidateCount = counts.candidateCount ?? 0;
  const titleCount = counts.titleCount ?? 0;
  const voteCount = counts.voteCount ?? 0;
  const windowInput = {
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    manualState: row.manualState,
  };

  return {
    id: row.id,
    name: row.name,
    isFeatured: row.isFeatured,
    isOpen: row.isOpen,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    manualState: row.manualState,
    status: resolveEventStatus(windowInput, now),
    isRosterLocked: isRosterLocked(windowInput, now),
    candidateCount,
    titleCount,
    voteCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listEvents(
  deps: EventDeps,
): Promise<AdminEventSummary[]> {
  requireAdmin(deps.session);
  const now = deps.now ?? new Date();
  const rows = await deps.db
    .select()
    .from(events)
    .orderBy(desc(events.isFeatured), desc(events.createdAt), desc(events.id));

  const [candidateCountRows, titleCountRows, voteCountRows] = await Promise.all(
    [
      deps.db
        .select({
          eventId: candidates.eventId,
          candidateCount: count(candidates.id),
        })
        .from(candidates)
        .groupBy(candidates.eventId),
      deps.db
        .select({
          eventId: titles.eventId,
          titleCount: count(titles.id),
        })
        .from(titles)
        .groupBy(titles.eventId),
      deps.db
        .select({
          eventId: votes.eventId,
          voteCount: count(votes.id),
        })
        .from(votes)
        .groupBy(votes.eventId),
    ],
  );

  const candidateCounts = new Map(
    candidateCountRows.map((row) => [row.eventId, Number(row.candidateCount)]),
  );
  const titleCounts = new Map(
    titleCountRows.map((row) => [row.eventId, Number(row.titleCount)]),
  );
  const voteCounts = new Map(
    voteCountRows.map((row) => [row.eventId, Number(row.voteCount)]),
  );

  return rows.map((row) =>
    toAdminEventSummary(row, now, {
      candidateCount: candidateCounts.get(row.id) ?? 0,
      titleCount: titleCounts.get(row.id) ?? 0,
      voteCount: voteCounts.get(row.id) ?? 0,
    }),
  );
}

export async function getEventById(
  deps: EventDeps,
  input: { id: string },
): Promise<AdminEventSummary> {
  requireAdmin(deps.session);
  const now = deps.now ?? new Date();
  assertValidEventId(input.id);

  const [row] = await deps.db
    .select()
    .from(events)
    .where(eq(events.id, input.id))
    .limit(1);

  if (!row) {
    throw new EventError("NOT_FOUND", "Event not found");
  }

  const [candidateCountRows, titleCountRows, voteCountRows] = await Promise.all(
    [
      deps.db
        .select({ candidateCount: count(candidates.id) })
        .from(candidates)
        .where(eq(candidates.eventId, row.id)),
      deps.db
        .select({ titleCount: count(titles.id) })
        .from(titles)
        .where(eq(titles.eventId, row.id)),
      deps.db
        .select({ voteCount: count(votes.id) })
        .from(votes)
        .where(eq(votes.eventId, row.id)),
    ],
  );

  return toAdminEventSummary(row, now, {
    candidateCount: Number(candidateCountRows[0]?.candidateCount ?? 0),
    titleCount: Number(titleCountRows[0]?.titleCount ?? 0),
    voteCount: Number(voteCountRows[0]?.voteCount ?? 0),
  });
}

function normalizeInitialTitles(
  rawTitles: Array<{ name: string; gender: string }> | undefined,
): Array<{ name: string; gender: Gender; sortOrder: number }> {
  if (rawTitles === undefined) return [];
  if (!Array.isArray(rawTitles)) {
    throw new EventError("VALIDATION_ERROR", "Titles must be a list");
  }
  if (rawTitles.length === 0) return [];

  const seenLower = new Set<string>();
  const normalized: Array<{ name: string; gender: Gender; sortOrder: number }> =
    [];

  for (let index = 0; index < rawTitles.length; index += 1) {
    const raw = rawTitles[index] as unknown;
    if (!raw || typeof raw !== "object") {
      throw new EventError("VALIDATION_ERROR", "Title entry is invalid");
    }
    const { name, gender } = raw as { name?: unknown; gender?: unknown };
    if (typeof name !== "string") {
      throw new EventError("VALIDATION_ERROR", "Title name is required");
    }
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      throw new EventError("VALIDATION_ERROR", "Title name is required");
    }
    if (!isValidGender(gender)) {
      throw new EventError(
        "VALIDATION_ERROR",
        "Title gender must be either Male or Female",
      );
    }
    const lowerName = trimmedName.toLowerCase();
    if (seenLower.has(lowerName)) {
      throw new EventError(
        "VALIDATION_ERROR",
        `Duplicate title name "${trimmedName}"`,
      );
    }
    seenLower.add(lowerName);
    normalized.push({
      name: trimmedName,
      gender,
      sortOrder: index,
    });
  }

  return normalized;
}

export async function createEvent(
  deps: EventDeps,
  input: {
    name: string;
    startsAt?: Date | null;
    endsAt?: Date | null;
    titles?: Array<{ name: string; gender: string }>;
  },
): Promise<AdminEventSummary> {
  requireAdmin(deps.session);
  const now = deps.now ?? new Date();

  const name = normalizeName(input.name);
  const startsAt = assertValidDate(input.startsAt ?? null, "Start time");
  const endsAt = assertValidDate(input.endsAt ?? null, "End time");
  assertValidWindow(startsAt, endsAt);
  const initialTitles = normalizeInitialTitles(input.titles);

  const created = await deps.db.transaction(async (tx) => {
    const [eventRow] = await tx
      .insert(events)
      .values({
        name,
        startsAt,
        endsAt,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (initialTitles.length > 0) {
      await tx.insert(titles).values(
        initialTitles.map((title) => ({
          eventId: eventRow.id,
          name: title.name,
          gender: title.gender,
          sortOrder: title.sortOrder,
        })),
      );
    }

    return eventRow;
  });

  return toAdminEventSummary(created, now, {
    titleCount: initialTitles.length,
  });
}

export async function updateEvent(
  deps: EventDeps,
  input: {
    id: string;
    name?: string;
    startsAt?: Date | null;
    endsAt?: Date | null;
  },
): Promise<AdminEventSummary> {
  requireAdmin(deps.session);
  const now = deps.now ?? new Date();
  assertValidEventId(input.id);

  return await deps.db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(events)
      .where(eq(events.id, input.id))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new EventError("NOT_FOUND", "Event not found");
    }

    const nextName =
      input.name !== undefined ? normalizeName(input.name) : existing.name;
    const nextStartsAt =
      input.startsAt !== undefined
        ? assertValidDate(input.startsAt, "Start time")
        : existing.startsAt;
    const nextEndsAt =
      input.endsAt !== undefined
        ? assertValidDate(input.endsAt, "End time")
        : existing.endsAt;

    assertValidWindow(nextStartsAt, nextEndsAt);

    const [updated] = await tx
      .update(events)
      .set({
        name: nextName,
        startsAt: nextStartsAt,
        endsAt: nextEndsAt,
        updatedAt: now,
      })
      .where(eq(events.id, input.id))
      .returning();

    if (!updated) {
      throw new EventError("NOT_FOUND", "Event not found");
    }

    return toAdminEventSummary(updated, now);
  });
}

export async function toggleEventVoting(
  deps: EventDeps,
  input: {
    id: string;
    manualState: Exclude<EventManualState, null>;
  },
): Promise<AdminEventSummary> {
  requireAdmin(deps.session);
  const now = deps.now ?? new Date();
  assertValidEventId(input.id);

  if (input.manualState !== "open" && input.manualState !== "closed") {
    throw new EventError(
      "VALIDATION_ERROR",
      "Manual voting state must be either open or closed",
    );
  }

  return await deps.db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(events)
      .where(eq(events.id, input.id))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new EventError("NOT_FOUND", "Event not found");
    }

    const isOpening = input.manualState === "open";
    const nextEndsAt =
      isOpening && existing.endsAt !== null && existing.endsAt <= now
        ? null
        : existing.endsAt;

    const [updated] = await tx
      .update(events)
      .set({
        isOpen: isOpening,
        manualState: input.manualState,
        endsAt: nextEndsAt,
        updatedAt: now,
      })
      .where(eq(events.id, input.id))
      .returning();

    if (!updated) {
      throw new EventError("NOT_FOUND", "Event not found");
    }

    return toAdminEventSummary(updated, now);
  });
}

export async function openEventVoting(
  deps: EventDeps,
  input: {
    id: string;
    endsAt?: Date | null;
  },
): Promise<AdminEventSummary> {
  requireAdmin(deps.session);
  const now = deps.now ?? new Date();
  assertValidEventId(input.id);
  const nextEndsAt = assertValidFutureEndTime(input.endsAt, now);

  return await deps.db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: events.id })
      .from(events)
      .where(eq(events.id, input.id))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new EventError("NOT_FOUND", "Event not found");
    }

    const [updated] = await tx
      .update(events)
      .set({
        isOpen: true,
        manualState: "open",
        endsAt: nextEndsAt,
        updatedAt: now,
      })
      .where(eq(events.id, input.id))
      .returning();

    if (!updated) {
      throw new EventError("NOT_FOUND", "Event not found");
    }

    return toAdminEventSummary(updated, now);
  });
}

export async function closeEventVoting(
  deps: EventDeps,
  input: {
    id: string;
  },
): Promise<AdminEventSummary> {
  requireAdmin(deps.session);
  const now = deps.now ?? new Date();
  assertValidEventId(input.id);

  return await deps.db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: events.id })
      .from(events)
      .where(eq(events.id, input.id))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new EventError("NOT_FOUND", "Event not found");
    }

    const [updated] = await tx
      .update(events)
      .set({
        isOpen: false,
        manualState: "closed",
        endsAt: null,
        updatedAt: now,
      })
      .where(eq(events.id, input.id))
      .returning();

    if (!updated) {
      throw new EventError("NOT_FOUND", "Event not found");
    }

    return toAdminEventSummary(updated, now);
  });
}

export async function updateEventEndsAt(
  deps: EventDeps,
  input: {
    id: string;
    endsAt: Date | null;
  },
): Promise<AdminEventSummary> {
  requireAdmin(deps.session);
  const now = deps.now ?? new Date();
  assertValidEventId(input.id);

  return await deps.db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(events)
      .where(eq(events.id, input.id))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new EventError("NOT_FOUND", "Event not found");
    }

    if (
      resolveVotingStatus(
        { isOpen: existing.isOpen, endsAt: existing.endsAt },
        now,
      ) !== "open"
    ) {
      throw new EventError(
        "VALIDATION_ERROR",
        "Voting is not open. Start voting before updating the end time.",
      );
    }

    const nextEndsAt = assertValidFutureEndTime(input.endsAt, now);

    const [updated] = await tx
      .update(events)
      .set({
        isOpen: true,
        manualState: "open",
        endsAt: nextEndsAt,
        updatedAt: now,
      })
      .where(eq(events.id, input.id))
      .returning();

    if (!updated) {
      throw new EventError("NOT_FOUND", "Event not found");
    }

    return toAdminEventSummary(updated, now);
  });
}

export async function setFeaturedEvent(
  deps: EventDeps,
  input: { eventId: string | null },
): Promise<AdminEventSummary | null> {
  requireAdmin(deps.session);
  const now = deps.now ?? new Date();

  if (input.eventId !== null) {
    assertValidEventId(input.eventId);
  }

  const updated = await deps.db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('hellocrown:featured_event'))`,
    );

    await tx
      .update(events)
      .set({ isFeatured: false, updatedAt: now })
      .where(eq(events.isFeatured, true));

    if (input.eventId === null) {
      return null;
    }

    const [featured] = await tx
      .update(events)
      .set({ isFeatured: true, updatedAt: now })
      .where(eq(events.id, input.eventId))
      .returning();

    if (!featured) {
      throw new EventError("NOT_FOUND", "Event not found");
    }

    return featured;
  });

  return updated ? toAdminEventSummary(updated, now) : null;
}

export async function deleteEvent(
  deps: EventDeps & { storage: ObjectStorage },
  input: { id: string },
): Promise<{ deletedId: string; wasFeatured: boolean }> {
  requireAdmin(deps.session);
  assertValidEventId(input.id);

  const result = await deps.db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: events.id, isFeatured: events.isFeatured })
      .from(events)
      .where(eq(events.id, input.id))
      .for("update")
      .limit(1);

    if (!existing) {
      throw new EventError("NOT_FOUND", "Event not found");
    }

    const candidatePhotos = await tx
      .select({ photoKey: candidates.photoKey })
      .from(candidates)
      .where(eq(candidates.eventId, input.id));

    await tx.delete(events).where(eq(events.id, input.id));

    return {
      deletedId: existing.id,
      wasFeatured: existing.isFeatured,
      photoKeys: candidatePhotos.map((row) => row.photoKey),
    };
  });

  if (result.photoKeys.length > 0) {
    await deleteStorageObjectsBestEffort(
      deps.storage,
      result.photoKeys,
      `deleteEvent:${result.deletedId}`,
    );
  }

  return { deletedId: result.deletedId, wasFeatured: result.wasFeatured };
}

export function groupCandidatesByGender<T extends { gender: Gender }>(
  rows: T[],
): Record<Gender, Array<Omit<T, "gender">>> {
  const grouped: Record<Gender, Array<Omit<T, "gender">>> = {
    male: [],
    female: [],
  };
  for (const { gender, ...rest } of rows) {
    grouped[gender].push(rest);
  }
  return grouped;
}

export async function getFeaturedEventPublicView(
  deps: PublicEventDeps,
): Promise<FeaturedEventPublicView | null> {
  const now = deps.now ?? new Date();

  const [eventRow] = await deps.db
    .select({
      id: events.id,
      name: events.name,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      manualState: events.manualState,
    })
    .from(events)
    .where(eq(events.isFeatured, true))
    .limit(1);

  if (!eventRow) {
    return null;
  }

  const status = resolveEventStatus(
    {
      startsAt: eventRow.startsAt,
      endsAt: eventRow.endsAt,
      manualState: eventRow.manualState,
    },
    now,
  );

  if (status === "draft" || status === "closed") {
    return {
      id: eventRow.id,
      name: eventRow.name,
      startsAt: eventRow.startsAt,
      endsAt: eventRow.endsAt,
      status,
      serverNow: now,
      titles: [],
    };
  }

  const [titleRows, candidateRows] = await Promise.all([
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
      .where(eq(candidates.eventId, eventRow.id))
      .orderBy(asc(candidates.createdAt), asc(candidates.id)),
  ]);

  const candidatesByGender = groupCandidatesByGender(candidateRows);

  const publicTitles: PublicTitle[] = [];
  for (const title of titleRows) {
    const eligibleCandidates = candidatesByGender[title.gender];
    if (eligibleCandidates.length === 0) {
      continue;
    }
    publicTitles.push({
      id: title.id,
      name: title.name,
      gender: title.gender,
      sortOrder: title.sortOrder,
      candidates: eligibleCandidates,
    });
  }

  return {
    id: eventRow.id,
    name: eventRow.name,
    startsAt: eventRow.startsAt,
    endsAt: eventRow.endsAt,
    status,
    serverNow: now,
    titles: publicTitles,
  };
}
