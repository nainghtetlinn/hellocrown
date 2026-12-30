import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/db";
import {
  type EventRow,
  events,
  type TitleRow,
  titleChoices,
  titles,
} from "@/db/schema";
import { requireAdmin, type SessionInfo } from "@/lib/auth/admin-guard";
import { isRosterLocked } from "@/lib/events/state-machine";
import { normalizeUuid } from "@/lib/uuid";
import { type Gender, isValidGender } from "./constants";

export type TitleDeps = {
  db: Database;
  session: SessionInfo;
  now?: Date;
};

export type TitleSummary = {
  id: string;
  eventId: string;
  name: string;
  gender: Gender;
  sortOrder: number;
};

export class TitleError extends Error {
  readonly code:
    | "VALIDATION_ERROR"
    | "NOT_FOUND"
    | "DUPLICATE_NAME"
    | "ROSTER_LOCKED"
    | "GENDER_LOCKED";
  readonly status: 400 | 404 | 409;

  constructor(
    code:
      | "VALIDATION_ERROR"
      | "NOT_FOUND"
      | "DUPLICATE_NAME"
      | "ROSTER_LOCKED"
      | "GENDER_LOCKED",
    message: string,
  ) {
    super(message);
    this.name = "TitleError";
    this.code = code;
    this.status =
      code === "NOT_FOUND" ? 404 : code === "VALIDATION_ERROR" ? 400 : 409;
  }
}

function toTitleSummary(row: TitleRow): TitleSummary {
  return {
    id: row.id,
    eventId: row.eventId,
    name: row.name,
    gender: row.gender,
    sortOrder: row.sortOrder,
  };
}

function assertValidUuid(id: string, entityLabel: string): void {
  if (!normalizeUuid(id)) {
    throw new TitleError("NOT_FOUND", `${entityLabel} not found`);
  }
}

function normalizeTitleName(name: unknown): string {
  if (typeof name !== "string") {
    throw new TitleError("VALIDATION_ERROR", "Title name is required");
  }
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw new TitleError("VALIDATION_ERROR", "Title name is required");
  }
  return trimmed;
}

function assertValidGender(gender: unknown): Gender {
  if (!isValidGender(gender)) {
    throw new TitleError(
      "VALIDATION_ERROR",
      "Title gender must be either Male or Female",
    );
  }
  return gender;
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { code?: unknown; cause?: unknown };
  if (record.code === "23505") return true;
  if (record.cause && typeof record.cause === "object") {
    return (record.cause as { code?: unknown }).code === "23505";
  }
  return false;
}

function assertEventUnlocked(event: EventRow, now: Date): void {
  if (
    isRosterLocked(
      {
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        manualState: event.manualState,
      },
      now,
    )
  ) {
    throw new TitleError(
      "ROSTER_LOCKED",
      "Voting is currently open. Close voting before making changes to Titles.",
    );
  }
}

type DbExecutor = Pick<Database, "select" | "insert" | "update" | "delete">;

async function lockAndLoadEvent(
  tx: DbExecutor,
  eventId: string,
): Promise<EventRow> {
  const [event] = await tx
    .select()
    .from(events)
    .where(eq(events.id, eventId))
    .for("update")
    .limit(1);

  if (!event) {
    throw new TitleError("NOT_FOUND", "Event not found");
  }
  return event;
}

export async function listTitles(
  deps: TitleDeps,
  input: { eventId: string },
): Promise<TitleSummary[]> {
  requireAdmin(deps.session);
  assertValidUuid(input.eventId, "Event");

  const [event] = await deps.db
    .select({ id: events.id })
    .from(events)
    .where(eq(events.id, input.eventId))
    .limit(1);

  if (!event) {
    throw new TitleError("NOT_FOUND", "Event not found");
  }

  const rows = await deps.db
    .select()
    .from(titles)
    .where(eq(titles.eventId, input.eventId))
    .orderBy(asc(titles.sortOrder), asc(titles.id));

  return rows.map(toTitleSummary);
}

export async function createTitle(
  deps: TitleDeps,
  input: { eventId: string; name: string; gender: string },
): Promise<TitleSummary> {
  requireAdmin(deps.session);
  assertValidUuid(input.eventId, "Event");
  const name = normalizeTitleName(input.name);
  const gender = assertValidGender(input.gender);
  const now = deps.now ?? new Date();

  try {
    return await deps.db.transaction(async (tx) => {
      const event = await lockAndLoadEvent(tx, input.eventId);
      assertEventUnlocked(event, now);

      const [{ nextOrder }] = await tx
        .select({
          nextOrder: sql<number>`COALESCE(MAX(${titles.sortOrder}), -1) + 1`,
        })
        .from(titles)
        .where(eq(titles.eventId, input.eventId));

      const [created] = await tx
        .insert(titles)
        .values({
          eventId: input.eventId,
          name,
          gender,
          sortOrder: Number(nextOrder),
        })
        .returning();

      return toTitleSummary(created);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TitleError(
        "DUPLICATE_NAME",
        `A title named "${name}" already exists in this event`,
      );
    }
    throw error;
  }
}

export async function createTitles(
  deps: TitleDeps,
  input: {
    eventId: string;
    titles: Array<{ name: string; gender: string }>;
  },
): Promise<TitleSummary[]> {
  requireAdmin(deps.session);
  assertValidUuid(input.eventId, "Event");

  if (!Array.isArray(input.titles) || input.titles.length === 0) {
    throw new TitleError("VALIDATION_ERROR", "At least one title is required");
  }

  const seenLower = new Set<string>();
  const normalized: Array<{ name: string; gender: Gender }> = [];

  for (const raw of input.titles) {
    if (!raw || typeof raw !== "object") {
      throw new TitleError("VALIDATION_ERROR", "Title entry is invalid");
    }
    const name = normalizeTitleName(raw.name);
    const gender = assertValidGender(raw.gender);
    const lower = name.toLowerCase();
    if (seenLower.has(lower)) {
      throw new TitleError("DUPLICATE_NAME", `Duplicate title name "${name}"`);
    }
    seenLower.add(lower);
    normalized.push({ name, gender });
  }

  const now = deps.now ?? new Date();

  try {
    return await deps.db.transaction(async (tx) => {
      const event = await lockAndLoadEvent(tx, input.eventId);
      assertEventUnlocked(event, now);

      const existingRows = await tx
        .select({ name: titles.name })
        .from(titles)
        .where(eq(titles.eventId, input.eventId));
      const existingLower = new Set(
        existingRows.map((row) => row.name.toLowerCase()),
      );

      for (const item of normalized) {
        if (existingLower.has(item.name.toLowerCase())) {
          throw new TitleError(
            "DUPLICATE_NAME",
            `A title named "${item.name}" already exists in this event`,
          );
        }
      }

      const [{ nextOrder }] = await tx
        .select({
          nextOrder: sql<number>`COALESCE(MAX(${titles.sortOrder}), -1) + 1`,
        })
        .from(titles)
        .where(eq(titles.eventId, input.eventId));

      const baseOrder = Number(nextOrder);
      const created = await tx
        .insert(titles)
        .values(
          normalized.map((item, index) => ({
            eventId: input.eventId,
            name: item.name,
            gender: item.gender,
            sortOrder: baseOrder + index,
          })),
        )
        .returning();

      return created
        .map(toTitleSummary)
        .sort((a, b) => a.sortOrder - b.sortOrder);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TitleError(
        "DUPLICATE_NAME",
        "One or more titles already exist in this event",
      );
    }
    throw error;
  }
}

export async function updateTitle(
  deps: TitleDeps,
  input: { eventId: string; id: string; name?: string; gender?: string },
): Promise<TitleSummary> {
  requireAdmin(deps.session);
  assertValidUuid(input.eventId, "Event");
  assertValidUuid(input.id, "Title");
  const nextName =
    input.name !== undefined ? normalizeTitleName(input.name) : undefined;
  const nextGender =
    input.gender !== undefined ? assertValidGender(input.gender) : undefined;
  const now = deps.now ?? new Date();
  let attemptedName = nextName ?? "";

  try {
    return await deps.db.transaction(async (tx) => {
      const event = await lockAndLoadEvent(tx, input.eventId);
      assertEventUnlocked(event, now);

      const [existing] = await tx
        .select()
        .from(titles)
        .where(and(eq(titles.id, input.id), eq(titles.eventId, input.eventId)))
        .limit(1);

      if (!existing) {
        throw new TitleError("NOT_FOUND", "Title not found");
      }

      if (nextGender !== undefined && nextGender !== existing.gender) {
        const [recordedChoice] = await tx
          .select({ id: titleChoices.id })
          .from(titleChoices)
          .where(
            and(
              eq(titleChoices.eventId, input.eventId),
              eq(titleChoices.titleId, existing.id),
            ),
          )
          .limit(1);

        if (recordedChoice) {
          throw new TitleError(
            "GENDER_LOCKED",
            "Gender cannot be changed after votes have been recorded.",
          );
        }
      }

      attemptedName = nextName ?? existing.name;

      const [updated] = await tx
        .update(titles)
        .set({
          name: attemptedName,
          gender: nextGender ?? existing.gender,
        })
        .where(and(eq(titles.id, input.id), eq(titles.eventId, input.eventId)))
        .returning();

      return toTitleSummary(updated);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new TitleError(
        "DUPLICATE_NAME",
        `A title named "${attemptedName}" already exists in this event`,
      );
    }
    throw error;
  }
}

export async function reorderTitles(
  deps: TitleDeps,
  input: { eventId: string; orderedIds: string[] },
): Promise<TitleSummary[]> {
  requireAdmin(deps.session);
  assertValidUuid(input.eventId, "Event");
  const now = deps.now ?? new Date();

  if (!Array.isArray(input.orderedIds)) {
    throw new TitleError("VALIDATION_ERROR", "orderedIds must be an array");
  }

  return await deps.db.transaction(async (tx) => {
    const event = await lockAndLoadEvent(tx, input.eventId);
    assertEventUnlocked(event, now);

    const existing = await tx
      .select()
      .from(titles)
      .where(eq(titles.eventId, input.eventId))
      .orderBy(asc(titles.sortOrder), asc(titles.id));

    const existingById = new Map(existing.map((row) => [row.id, row]));
    const normalizedOrderedIds = input.orderedIds.map(
      (id) => normalizeUuid(id) ?? id,
    );
    const uniqueOrderedIds = new Set(normalizedOrderedIds);

    if (
      normalizedOrderedIds.length !== existing.length ||
      uniqueOrderedIds.size !== existing.length ||
      normalizedOrderedIds.some((id) => !existingById.has(id))
    ) {
      throw new TitleError(
        "VALIDATION_ERROR",
        "Reorder list must include every title in this event exactly once",
      );
    }

    if (existing.length === 0) {
      return [];
    }

    const caseChunks = normalizedOrderedIds.map(
      (id, index) =>
        sql`WHEN ${titles.id} = ${id}::uuid THEN ${index}::integer`,
    );
    const updatedRows = await tx
      .update(titles)
      .set({
        sortOrder: sql`CASE ${sql.join(caseChunks, sql` `)} END`,
      })
      .where(
        and(
          eq(titles.eventId, input.eventId),
          inArray(titles.id, normalizedOrderedIds),
        ),
      )
      .returning();

    const updatedById = new Map(updatedRows.map((row) => [row.id, row]));
    return normalizedOrderedIds.map((id) => {
      const row = updatedById.get(id);
      if (!row) {
        throw new TitleError("NOT_FOUND", "Title not found");
      }
      return toTitleSummary(row);
    });
  });
}

export async function deleteTitle(
  deps: TitleDeps,
  input: { eventId: string; id: string },
): Promise<{ deletedId: string }> {
  requireAdmin(deps.session);
  assertValidUuid(input.eventId, "Event");
  assertValidUuid(input.id, "Title");
  const now = deps.now ?? new Date();

  return await deps.db.transaction(async (tx) => {
    const event = await lockAndLoadEvent(tx, input.eventId);
    assertEventUnlocked(event, now);

    const [deleted] = await tx
      .delete(titles)
      .where(and(eq(titles.id, input.id), eq(titles.eventId, input.eventId)))
      .returning({ id: titles.id });

    if (!deleted) {
      throw new TitleError("NOT_FOUND", "Title not found");
    }

    return { deletedId: deleted.id };
  });
}
