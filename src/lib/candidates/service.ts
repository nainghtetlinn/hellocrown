import { randomUUID } from "node:crypto";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import type { Database } from "@/db";
import {
  type CandidateRow,
  candidates,
  type EventRow,
  events,
  titleChoices,
} from "@/db/schema";
import { requireAdmin, type SessionInfo } from "@/lib/auth/admin-guard";
import { isRosterLocked } from "@/lib/events/state-machine";
import { deleteStorageObjectsBestEffort } from "@/lib/storage/cleanup";
import type { ObjectStorage, StoredObject } from "@/lib/storage/types";
import { type Gender, isValidGender } from "@/lib/titles/constants";
import { normalizeUuid } from "@/lib/uuid";
import {
  type CandidatePhotoInput,
  CandidatePhotoValidationError,
  type ValidatedCandidatePhoto,
  validateCandidatePhoto,
} from "./photo";

export type CandidateDeps = {
  db: Database;
  storage: ObjectStorage;
  session: SessionInfo;
  now?: Date;
};

export type CandidateSummary = {
  id: string;
  eventId: string;
  name: string;
  rollNo: string;
  gender: Gender;
  photoKey: string;
  photoUrl: string;
  createdAt: Date;
  updatedAt: Date;
};

export class CandidateError extends Error {
  readonly code:
    | "VALIDATION_ERROR"
    | "NOT_FOUND"
    | "DUPLICATE_ROLL_NO"
    | "ROSTER_LOCKED"
    | "GENDER_LOCKED";
  readonly status: 400 | 404 | 409;

  constructor(
    code:
      | "VALIDATION_ERROR"
      | "NOT_FOUND"
      | "DUPLICATE_ROLL_NO"
      | "ROSTER_LOCKED"
      | "GENDER_LOCKED",
    message: string,
  ) {
    super(message);
    this.name = "CandidateError";
    this.code = code;
    this.status =
      code === "NOT_FOUND" ? 404 : code === "VALIDATION_ERROR" ? 400 : 409;
  }
}

function toCandidateSummary(row: CandidateRow): CandidateSummary {
  return {
    id: row.id,
    eventId: row.eventId,
    name: row.name,
    rollNo: row.rollNo,
    gender: row.gender,
    photoKey: row.photoKey,
    photoUrl: row.photoUrl,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function assertValidUuid(id: string, entityLabel: string): void {
  if (!normalizeUuid(id)) {
    throw new CandidateError("NOT_FOUND", `${entityLabel} not found`);
  }
}

function normalizeRequiredText(value: unknown, fieldLabel: string): string {
  if (typeof value !== "string") {
    throw new CandidateError("VALIDATION_ERROR", `${fieldLabel} is required`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new CandidateError("VALIDATION_ERROR", `${fieldLabel} is required`);
  }
  return trimmed;
}

function assertValidGender(gender: unknown): Gender {
  if (!isValidGender(gender)) {
    throw new CandidateError(
      "VALIDATION_ERROR",
      "Candidate gender must be either Male or Female",
    );
  }
  return gender;
}

function validatePhotoOrThrow(
  photo: CandidatePhotoInput | null | undefined,
): ValidatedCandidatePhoto {
  try {
    return validateCandidatePhoto(photo);
  } catch (error) {
    if (error instanceof CandidatePhotoValidationError) {
      throw new CandidateError("VALIDATION_ERROR", error.message);
    }
    throw error;
  }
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
    throw new CandidateError(
      "ROSTER_LOCKED",
      "Voting is currently open. Close voting before making changes to Candidates.",
    );
  }
}

function buildPhotoKey(
  eventId: string,
  extension: ValidatedCandidatePhoto["extension"],
): string {
  return `events/${eventId}/candidates/${randomUUID()}.${extension}`;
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
    throw new CandidateError("NOT_FOUND", "Event not found");
  }
  return event;
}

async function assertRollNoAvailable(
  db: DbExecutor,
  eventId: string,
  rollNo: string,
  excludeCandidateId?: string,
): Promise<void> {
  const whereClause = excludeCandidateId
    ? and(
        eq(candidates.eventId, eventId),
        sql`lower(${candidates.rollNo}) = ${rollNo.toLowerCase()}`,
        ne(candidates.id, excludeCandidateId),
      )
    : and(
        eq(candidates.eventId, eventId),
        sql`lower(${candidates.rollNo}) = ${rollNo.toLowerCase()}`,
      );

  const [duplicate] = await db
    .select({ id: candidates.id })
    .from(candidates)
    .where(whereClause)
    .limit(1);

  if (duplicate) {
    throw new CandidateError(
      "DUPLICATE_ROLL_NO",
      `A candidate with roll number "${rollNo}" already exists in this event`,
    );
  }
}

export async function listCandidates(
  deps: Pick<CandidateDeps, "db" | "session">,
  input: { eventId: string },
): Promise<CandidateSummary[]> {
  requireAdmin(deps.session);
  assertValidUuid(input.eventId, "Event");

  const [event] = await deps.db
    .select({ id: events.id })
    .from(events)
    .where(eq(events.id, input.eventId))
    .limit(1);

  if (!event) {
    throw new CandidateError("NOT_FOUND", "Event not found");
  }

  const rows = await deps.db
    .select()
    .from(candidates)
    .where(eq(candidates.eventId, input.eventId))
    .orderBy(asc(candidates.createdAt), asc(candidates.id));

  return rows.map(toCandidateSummary);
}

export async function createCandidate(
  deps: CandidateDeps,
  input: {
    eventId: string;
    name: string;
    rollNo: string;
    gender: string;
    photo: CandidatePhotoInput;
  },
): Promise<CandidateSummary> {
  requireAdmin(deps.session);
  assertValidUuid(input.eventId, "Event");
  const name = normalizeRequiredText(input.name, "Candidate name");
  const rollNo = normalizeRequiredText(input.rollNo, "Roll number");
  const gender = assertValidGender(input.gender);
  const validatedPhoto = validatePhotoOrThrow(input.photo);
  const now = deps.now ?? new Date();

  const [eventBefore] = await deps.db
    .select()
    .from(events)
    .where(eq(events.id, input.eventId))
    .limit(1);
  if (!eventBefore) {
    throw new CandidateError("NOT_FOUND", "Event not found");
  }
  assertEventUnlocked(eventBefore, now);
  await assertRollNoAvailable(deps.db, input.eventId, rollNo);

  const uploaded = await deps.storage.put({
    key: buildPhotoKey(input.eventId, validatedPhoto.extension),
    body: validatedPhoto.body,
    contentType: validatedPhoto.contentType,
  });

  try {
    return await deps.db.transaction(async (tx) => {
      const lockNow = deps.now ?? new Date();
      const event = await lockAndLoadEvent(tx, input.eventId);
      assertEventUnlocked(event, lockNow);

      const [created] = await tx
        .insert(candidates)
        .values({
          eventId: input.eventId,
          name,
          rollNo,
          gender,
          photoKey: uploaded.key,
          photoUrl: uploaded.url,
          createdAt: lockNow,
          updatedAt: lockNow,
        })
        .returning();

      return toCandidateSummary(created);
    });
  } catch (error) {
    await deleteStorageObjectsBestEffort(
      deps.storage,
      [uploaded.key],
      "createCandidate rollback",
    );
    if (isUniqueViolation(error)) {
      throw new CandidateError(
        "DUPLICATE_ROLL_NO",
        `A candidate with roll number "${rollNo}" already exists in this event`,
      );
    }
    throw error;
  }
}

export async function updateCandidate(
  deps: CandidateDeps,
  input: {
    eventId: string;
    id: string;
    name?: string;
    rollNo?: string;
    gender?: string;
    photo?: CandidatePhotoInput;
  },
): Promise<CandidateSummary> {
  requireAdmin(deps.session);
  assertValidUuid(input.eventId, "Event");
  assertValidUuid(input.id, "Candidate");
  const nextName =
    input.name !== undefined
      ? normalizeRequiredText(input.name, "Candidate name")
      : undefined;
  const nextRollNo =
    input.rollNo !== undefined
      ? normalizeRequiredText(input.rollNo, "Roll number")
      : undefined;
  const nextGender =
    input.gender !== undefined ? assertValidGender(input.gender) : undefined;
  const validatedPhoto =
    input.photo !== undefined ? validatePhotoOrThrow(input.photo) : undefined;
  const now = deps.now ?? new Date();

  const [eventBefore] = await deps.db
    .select()
    .from(events)
    .where(eq(events.id, input.eventId))
    .limit(1);
  if (!eventBefore) {
    throw new CandidateError("NOT_FOUND", "Event not found");
  }
  assertEventUnlocked(eventBefore, now);

  const [existingBefore] = await deps.db
    .select()
    .from(candidates)
    .where(
      and(eq(candidates.id, input.id), eq(candidates.eventId, input.eventId)),
    )
    .limit(1);
  if (!existingBefore) {
    throw new CandidateError("NOT_FOUND", "Candidate not found");
  }
  if (nextRollNo !== undefined) {
    await assertRollNoAvailable(deps.db, input.eventId, nextRollNo, input.id);
  }

  let uploaded: StoredObject | undefined;
  if (validatedPhoto) {
    uploaded = await deps.storage.put({
      key: buildPhotoKey(input.eventId, validatedPhoto.extension),
      body: validatedPhoto.body,
      contentType: validatedPhoto.contentType,
    });
  }

  let attemptedRollNo = nextRollNo ?? existingBefore.rollNo;
  let updatedResult: { summary: CandidateSummary; replacedPhotoKey?: string };

  try {
    updatedResult = await deps.db.transaction(async (tx) => {
      const lockNow = deps.now ?? new Date();
      const event = await lockAndLoadEvent(tx, input.eventId);
      assertEventUnlocked(event, lockNow);

      const [existing] = await tx
        .select()
        .from(candidates)
        .where(
          and(
            eq(candidates.id, input.id),
            eq(candidates.eventId, input.eventId),
          ),
        )
        .limit(1);

      if (!existing) {
        throw new CandidateError("NOT_FOUND", "Candidate not found");
      }

      if (nextGender !== undefined && nextGender !== existing.gender) {
        const [recordedChoice] = await tx
          .select({ id: titleChoices.id })
          .from(titleChoices)
          .where(
            and(
              eq(titleChoices.eventId, input.eventId),
              eq(titleChoices.candidateId, existing.id),
            ),
          )
          .limit(1);

        if (recordedChoice) {
          throw new CandidateError(
            "GENDER_LOCKED",
            "Gender cannot be changed after votes have been recorded.",
          );
        }
      }

      attemptedRollNo = nextRollNo ?? existing.rollNo;

      const [updated] = await tx
        .update(candidates)
        .set({
          name: nextName ?? existing.name,
          rollNo: attemptedRollNo,
          gender: nextGender ?? existing.gender,
          photoKey: uploaded ? uploaded.key : existing.photoKey,
          photoUrl: uploaded ? uploaded.url : existing.photoUrl,
          updatedAt: lockNow,
        })
        .where(
          and(
            eq(candidates.id, input.id),
            eq(candidates.eventId, input.eventId),
          ),
        )
        .returning();

      return {
        summary: toCandidateSummary(updated),
        replacedPhotoKey:
          uploaded && existing.photoKey !== uploaded.key
            ? existing.photoKey
            : undefined,
      };
    });
  } catch (error) {
    if (uploaded) {
      await deleteStorageObjectsBestEffort(
        deps.storage,
        [uploaded.key],
        "updateCandidate rollback",
      );
    }
    if (isUniqueViolation(error)) {
      throw new CandidateError(
        "DUPLICATE_ROLL_NO",
        `A candidate with roll number "${attemptedRollNo}" already exists in this event`,
      );
    }
    throw error;
  }

  if (updatedResult.replacedPhotoKey) {
    await deleteStorageObjectsBestEffort(
      deps.storage,
      [updatedResult.replacedPhotoKey],
      "updateCandidate replace photo",
    );
  }

  return updatedResult.summary;
}

export async function deleteCandidate(
  deps: CandidateDeps,
  input: { eventId: string; id: string },
): Promise<{ deletedId: string }> {
  requireAdmin(deps.session);
  assertValidUuid(input.eventId, "Event");
  assertValidUuid(input.id, "Candidate");
  const now = deps.now ?? new Date();

  const deleted = await deps.db.transaction(async (tx) => {
    const event = await lockAndLoadEvent(tx, input.eventId);
    assertEventUnlocked(event, now);

    const [row] = await tx
      .delete(candidates)
      .where(
        and(eq(candidates.id, input.id), eq(candidates.eventId, input.eventId)),
      )
      .returning({ id: candidates.id, photoKey: candidates.photoKey });

    if (!row) {
      throw new CandidateError("NOT_FOUND", "Candidate not found");
    }

    return row;
  });

  await deleteStorageObjectsBestEffort(
    deps.storage,
    [deleted.photoKey],
    "deleteCandidate",
  );

  return { deletedId: deleted.id };
}
