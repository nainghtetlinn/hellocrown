"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { AuthError, requireAdmin } from "@/lib/auth/admin-guard";
import { getServerSession } from "@/lib/auth/session";
import {
  closeEventVoting,
  createEvent,
  deleteEvent,
  EventError,
  openEventVoting,
  setFeaturedEvent,
  toggleEventVoting,
  updateEvent,
  updateEventEndsAt,
} from "@/lib/events/service";
import type { EventManualState, EventStatus } from "@/lib/events/state-machine";
import { getLazyObjectStorage } from "@/lib/storage/neon-s3";

export type ActionFailure = {
  ok: false;
  error: string;
  code?: AuthError["code"] | EventError["code"];
};

export type ActionResult<T = unknown> =
  | (T extends object ? { ok: true } & T : { ok: true })
  | ActionFailure;

function parseOptionalIsoDate(
  value: string | null | undefined,
  fieldLabel: string,
): Date | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new EventError(
      "VALIDATION_ERROR",
      `${fieldLabel} must be a valid date`,
    );
  }
  if (value.trim() === "") return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new EventError(
      "VALIDATION_ERROR",
      `${fieldLabel} must be a valid date`,
    );
  }
  return parsed;
}

function toActionError(error: unknown): ActionFailure {
  if (error instanceof AuthError || error instanceof EventError) {
    return { ok: false, error: error.message, code: error.code };
  }
  console.error("Admin event action failed:", error);
  return { ok: false, error: "Something went wrong. Please try again." };
}

async function runAdminEventAction<T extends object>(
  fn: (
    session: NonNullable<Awaited<ReturnType<typeof getServerSession>>>,
  ) => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const session = await getServerSession();
    requireAdmin(session);
    const data = await fn(session!);
    revalidatePath("/admin");
    revalidatePath("/");
    return { ok: true, ...data } as ActionResult<T>;
  } catch (error) {
    return toActionError(error);
  }
}

export async function createEventAction(input: {
  name: string;
  startsAt?: string | null;
  endsAt?: string | null;
  titles?: Array<{ name: string; gender: string }>;
}): Promise<ActionResult<{ eventId: string }>> {
  return runAdminEventAction(async (session) => {
    const startsAt = parseOptionalIsoDate(input.startsAt, "Start time");
    const endsAt = parseOptionalIsoDate(input.endsAt, "End time");
    const created = await createEvent(
      { db: getDb(), session },
      { name: input.name, startsAt, endsAt, titles: input.titles },
    );
    return { eventId: created.id };
  });
}

export async function renameEventAction(input: {
  id: string;
  name: string;
}): Promise<ActionResult> {
  return runAdminEventAction(async (session) => {
    await updateEvent(
      { db: getDb(), session },
      { id: input.id, name: input.name },
    );
    return {};
  });
}

export async function updateEventScheduleAction(input: {
  id: string;
  startsAt: string | null;
  endsAt: string | null;
}): Promise<
  ActionResult<{
    status: EventStatus;
    endsAt: string | null;
  }>
> {
  return runAdminEventAction(async (session) => {
    const startsAt = parseOptionalIsoDate(input.startsAt, "Start time");
    const endsAt = parseOptionalIsoDate(input.endsAt, "End time");
    const updated = await updateEvent(
      { db: getDb(), session },
      { id: input.id, startsAt, endsAt },
    );
    revalidatePath(`/admin/events/${input.id}`);
    return {
      status: updated.status,
      endsAt: updated.endsAt ? updated.endsAt.toISOString() : null,
    };
  });
}

export async function toggleEventVotingAction(input: {
  id: string;
  manualState: Exclude<EventManualState, null>;
}): Promise<
  ActionResult<{
    status: EventStatus;
    endsAt: string | null;
  }>
> {
  return runAdminEventAction(async (session) => {
    const updated = await toggleEventVoting(
      { db: getDb(), session },
      { id: input.id, manualState: input.manualState },
    );
    revalidatePath(`/admin/events/${input.id}`);
    return {
      status: updated.status,
      endsAt: updated.endsAt ? updated.endsAt.toISOString() : null,
    };
  });
}

export async function openEventVotingAction(input: {
  id: string;
  endsAt: string | null;
}): Promise<ActionResult> {
  return runAdminEventAction(async (session) => {
    const endsAt = parseOptionalIsoDate(input.endsAt, "End time");
    await openEventVoting({ db: getDb(), session }, { id: input.id, endsAt });
    revalidatePath(`/admin/events/${input.id}`);
    return {};
  });
}

export async function closeEventVotingAction(input: {
  id: string;
}): Promise<ActionResult> {
  return runAdminEventAction(async (session) => {
    await closeEventVoting({ db: getDb(), session }, { id: input.id });
    revalidatePath(`/admin/events/${input.id}`);
    return {};
  });
}

export async function updateEventEndsAtAction(input: {
  id: string;
  endsAt: string | null;
}): Promise<ActionResult> {
  return runAdminEventAction(async (session) => {
    const endsAt = parseOptionalIsoDate(input.endsAt, "End time");
    await updateEventEndsAt({ db: getDb(), session }, { id: input.id, endsAt });
    revalidatePath(`/admin/events/${input.id}`);
    return {};
  });
}

export async function setFeaturedEventAction(input: {
  eventId: string | null;
}): Promise<ActionResult> {
  return runAdminEventAction(async (session) => {
    await setFeaturedEvent(
      { db: getDb(), session },
      { eventId: input.eventId },
    );
    return {};
  });
}

export async function deleteEventAction(input: {
  id: string;
}): Promise<ActionResult> {
  return runAdminEventAction(async (session) => {
    await deleteEvent(
      { db: getDb(), storage: getLazyObjectStorage(), session },
      { id: input.id },
    );
    return {};
  });
}
