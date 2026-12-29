"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { AuthError, requireAdmin } from "@/lib/auth/admin-guard";
import { getServerSession } from "@/lib/auth/session";
import {
  createTitle,
  deleteTitle,
  reorderTitles,
  TitleError,
  type TitleSummary,
  updateTitle,
} from "@/lib/titles/service";

export type TitleActionFailure = {
  ok: false;
  error: string;
  code?: AuthError["code"] | TitleError["code"];
};

export type TitleActionResult<T = unknown> =
  | (T extends object ? { ok: true } & T : { ok: true })
  | TitleActionFailure;

function toActionError(error: unknown): TitleActionFailure {
  if (error instanceof AuthError || error instanceof TitleError) {
    return { ok: false, error: error.message, code: error.code };
  }
  console.error("Admin title action failed:", error);
  return { ok: false, error: "Something went wrong. Please try again." };
}

async function runAdminTitleAction<T extends object>(
  eventId: string,
  fn: (
    session: NonNullable<Awaited<ReturnType<typeof getServerSession>>>,
  ) => Promise<T>,
): Promise<TitleActionResult<T>> {
  try {
    const session = await getServerSession();
    requireAdmin(session);
    const data = await fn(session!);
    revalidatePath(`/admin/events/${eventId}`);
    revalidatePath("/admin");
    revalidatePath("/");
    return { ok: true, ...data } as TitleActionResult<T>;
  } catch (error) {
    return toActionError(error);
  }
}

export async function createTitleAction(input: {
  eventId: string;
  name: string;
  gender: string;
}): Promise<TitleActionResult<{ title: TitleSummary }>> {
  return runAdminTitleAction(input.eventId, async (session) => {
    const title = await createTitle({ db: getDb(), session }, input);
    return { title };
  });
}

export async function updateTitleAction(input: {
  eventId: string;
  id: string;
  name?: string;
  gender?: string;
}): Promise<TitleActionResult<{ title: TitleSummary }>> {
  return runAdminTitleAction(input.eventId, async (session) => {
    const title = await updateTitle({ db: getDb(), session }, input);
    return { title };
  });
}

export async function reorderTitlesAction(input: {
  eventId: string;
  orderedIds: string[];
}): Promise<TitleActionResult<{ titles: TitleSummary[] }>> {
  return runAdminTitleAction(input.eventId, async (session) => {
    const titles = await reorderTitles({ db: getDb(), session }, input);
    return { titles };
  });
}

export async function deleteTitleAction(input: {
  eventId: string;
  id: string;
}): Promise<TitleActionResult<{ deletedId: string }>> {
  return runAdminTitleAction(input.eventId, async (session) => {
    return deleteTitle({ db: getDb(), session }, input);
  });
}
