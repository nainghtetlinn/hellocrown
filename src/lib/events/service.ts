import { asc, count, desc, eq, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { candidates, type EventRow, events, titles } from "@/db/schema";
import { requireAdmin, type SessionInfo } from "@/lib/auth/admin-guard";
import { deleteStorageObjectsBestEffort } from "@/lib/storage/cleanup";
import type { ObjectStorage } from "@/lib/storage/types";
import { type Gender, isValidGender } from "@/lib/titles/constants";
import {
  type EventManualState,
  type EventStatus,
  isRosterLocked,
  resolveEventStatus,
} from "./state-machine";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  startsAt: Date | null;
  endsAt: Date | null;
  manualState: EventManualState;
  hasOpenedVoting: boolean;
  status: EventStatus;
  isRosterLocked: boolean;
  candidateCount: number;
  ballotCount: number;
  createdAt: Date;
  updatedAt: Date;
};

export type FeaturedEventSummary = {
  id: string;
  name: string;
  startsAt: Date | null;
  endsAt: Date | null;
  status: EventStatus;
  serverNow: Date;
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

function assertValidEventId(id: string): void {
  if (!UUID_RE.test(id)) {
    throw new EventError("NOT_FOUND", "Event not found");
  }
}

function shouldLatchVotingOpened(row: EventRow, now: Date): boolean {
  return (
    row.hasOpenedVoting ||
    isRosterLocked(
      {
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        manualState: row.manualState,
        hasOpenedVoting: row.hasOpenedVoting,
      },
      now,
    )
  );
}

export function toAdminEventSummary(
  row: EventRow,
  now: Date,
  counts: { candidateCount?: number; ballotCount?: number } = {},
): AdminEventSummary {
  const candidateCount = counts.candidateCount ?? 0;
  const ballotCount = counts.ballotCount ?? 0;
  const windowInput = {
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    manualState: row.manualState,
    hasOpenedVoting: row.hasOpenedVoting,
    ballotCount,
  };

  return {
    id: row.id,
    name: row.name,
    isFeatured: row.isFeatured,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    manualState: row.manualState,
    hasOpenedVoting: row.hasOpenedVoting,
    status: resolveEventStatus(windowInput, now),
    isRosterLocked: isRosterLocked(windowInput, now),
    candidateCount,
    ballotCount,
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

  const candidateCountRows = await deps.db
    .select({
      eventId: candidates.eventId,
      candidateCount: count(candidates.id),
    })
    .from(candidates)
    .groupBy(candidates.eventId);

  const candidateCounts = new Map(
    candidateCountRows.map((row) => [row.eventId, Number(row.candidateCount)]),
  );

  return rows.map((row) =>
    toAdminEventSummary(row, now, {
      candidateCount: candidateCounts.get(row.id) ?? 0,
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

  const [countRow] = await deps.db
    .select({ candidateCount: count(candidates.id) })
    .from(candidates)
    .where(eq(candidates.eventId, row.id));

  return toAdminEventSummary(row, now, {
    candidateCount: Number(countRow?.candidateCount ?? 0),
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

  return toAdminEventSummary(created, now);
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
        hasOpenedVoting: shouldLatchVotingOpened(existing, now),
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
        manualState: input.manualState,
        hasOpenedVoting: isOpening || shouldLatchVotingOpened(existing, now),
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

export async function getFeaturedEventSummary(
  deps: PublicEventDeps,
): Promise<FeaturedEventSummary | null> {
  const now = deps.now ?? new Date();

  const [row] = await deps.db
    .select()
    .from(events)
    .where(eq(events.isFeatured, true))
    .limit(1);

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    status: resolveEventStatus(
      {
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        manualState: row.manualState,
      },
      now,
    ),
    serverNow: now,
  };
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

  const candidatesByGender: Record<Gender, PublicCandidate[]> = {
    male: [],
    female: [],
  };
  for (const candidate of candidateRows) {
    candidatesByGender[candidate.gender].push({
      id: candidate.id,
      name: candidate.name,
      rollNo: candidate.rollNo,
      photoUrl: candidate.photoUrl,
    });
  }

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
