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
  updateEvent,
  updateEventEndsAt,
} from "@/lib/events/service";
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
  titles?: Array<{ name: string; gender: string }>;
}): Promise<ActionResult<{ eventId: string }>> {
  return runAdminEventAction(async (session) => {
    const created = await createEvent(
      { db: getDb(), session },
      { name: input.name, titles: input.titles },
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
