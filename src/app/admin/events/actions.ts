"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { AuthError } from "@/lib/auth/admin-guard";
import { getServerSession } from "@/lib/auth/session";
import {
  createEvent,
  deleteEvent,
  EventError,
  setFeaturedEvent,
  updateEvent,
} from "@/lib/events/service";

export type ActionFailure = { ok: false; error: string; code?: string };

export type ActionResult<T = unknown> =
  | (T extends object ? { ok: true } & T : { ok: true })
  | ActionFailure;

function parseOptionalIsoDate(
  value: string | null | undefined,
  fieldLabel: string,
): Date | null {
  if (!value || value.trim() === "") return null;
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

function revalidateEventViews() {
  revalidatePath("/admin");
  revalidatePath("/");
}

export async function createEventAction(input: {
  name: string;
  startsAt?: string | null;
  endsAt?: string | null;
}): Promise<ActionResult<{ eventId: string }>> {
  try {
    const session = await getServerSession();
    const startsAt = parseOptionalIsoDate(input.startsAt, "Start time");
    const endsAt = parseOptionalIsoDate(input.endsAt, "End time");

    const created = await createEvent(
      { db: getDb(), session },
      { name: input.name, startsAt, endsAt },
    );

    revalidateEventViews();
    return { ok: true, eventId: created.id };
  } catch (error) {
    return toActionError(error);
  }
}

export async function renameEventAction(input: {
  id: string;
  name: string;
}): Promise<ActionResult> {
  try {
    const session = await getServerSession();
    await updateEvent(
      { db: getDb(), session },
      { id: input.id, name: input.name },
    );

    revalidateEventViews();
    return { ok: true };
  } catch (error) {
    return toActionError(error);
  }
}

export async function setFeaturedEventAction(input: {
  eventId: string | null;
}): Promise<ActionResult> {
  try {
    const session = await getServerSession();
    await setFeaturedEvent(
      { db: getDb(), session },
      { eventId: input.eventId },
    );

    revalidateEventViews();
    return { ok: true };
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteEventAction(input: {
  id: string;
}): Promise<ActionResult> {
  try {
    const session = await getServerSession();
    await deleteEvent({ db: getDb(), session }, { id: input.id });

    revalidateEventViews();
    return { ok: true };
  } catch (error) {
    return toActionError(error);
  }
}
