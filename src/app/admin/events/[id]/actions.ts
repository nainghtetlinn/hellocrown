"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { AuthError, requireAdmin } from "@/lib/auth/admin-guard";
import { getServerSession } from "@/lib/auth/session";
import {
  CandidateError,
  type CandidateSummary,
  createCandidate,
  deleteCandidate,
  updateCandidate,
} from "@/lib/candidates/service";
import { getObjectStorage } from "@/lib/storage/neon-s3";
import {
  createTitle,
  deleteTitle,
  reorderTitles,
  TitleError,
  type TitleSummary,
  updateTitle,
} from "@/lib/titles/service";

export type RosterActionFailure = {
  ok: false;
  error: string;
  code?: AuthError["code"] | TitleError["code"] | CandidateError["code"];
};

export type TitleActionFailure = RosterActionFailure;

export type TitleActionResult<T = unknown> =
  | (T extends object ? { ok: true } & T : { ok: true })
  | RosterActionFailure;

export type CandidateActionResult<T = unknown> =
  | (T extends object ? { ok: true } & T : { ok: true })
  | RosterActionFailure;

export type SerializedCandidate = Omit<
  CandidateSummary,
  "createdAt" | "updatedAt"
> & {
  createdAt: string;
  updatedAt: string;
};

function serializeCandidate(candidate: CandidateSummary): SerializedCandidate {
  return {
    ...candidate,
    createdAt: candidate.createdAt.toISOString(),
    updatedAt: candidate.updatedAt.toISOString(),
  };
}

function toActionError(error: unknown): RosterActionFailure {
  if (
    error instanceof AuthError ||
    error instanceof TitleError ||
    error instanceof CandidateError
  ) {
    return { ok: false, error: error.message, code: error.code };
  }
  console.error("Admin roster action failed:", error);
  return { ok: false, error: "Something went wrong. Please try again." };
}

function readFormText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

async function readFormPhoto(
  formData: FormData,
  key: string,
  required: boolean,
): Promise<{ body: Uint8Array; contentType: string } | undefined> {
  const value = formData.get(key);
  if (!(value instanceof File) || value.size === 0) {
    if (required) {
      throw new CandidateError(
        "VALIDATION_ERROR",
        "Candidate photo is required",
      );
    }
    return undefined;
  }

  const bytes = new Uint8Array(await value.arrayBuffer());
  return {
    body: bytes,
    contentType: value.type,
  };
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

export async function createCandidateAction(
  formData: FormData,
): Promise<CandidateActionResult<{ candidate: SerializedCandidate }>> {
  try {
    const session = await getServerSession();
    requireAdmin(session);
    const eventId = readFormText(formData, "eventId");
    const name = readFormText(formData, "name");
    const rollNo = readFormText(formData, "rollNo");
    const gender = readFormText(formData, "gender");
    const photo = await readFormPhoto(formData, "photo", true);

    const candidate = await createCandidate(
      { db: getDb(), storage: getObjectStorage(), session: session! },
      { eventId, name, rollNo, gender, photo: photo! },
    );
    revalidatePath(`/admin/events/${eventId}`);
    revalidatePath("/admin");
    revalidatePath("/");
    return { ok: true, candidate: serializeCandidate(candidate) };
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateCandidateAction(
  formData: FormData,
): Promise<CandidateActionResult<{ candidate: SerializedCandidate }>> {
  try {
    const session = await getServerSession();
    requireAdmin(session);
    const eventId = readFormText(formData, "eventId");
    const id = readFormText(formData, "id");
    const name = formData.has("name")
      ? readFormText(formData, "name")
      : undefined;
    const rollNo = formData.has("rollNo")
      ? readFormText(formData, "rollNo")
      : undefined;
    const gender = formData.has("gender")
      ? readFormText(formData, "gender")
      : undefined;
    const photo = await readFormPhoto(formData, "photo", false);

    const candidate = await updateCandidate(
      { db: getDb(), storage: getObjectStorage(), session: session! },
      { eventId, id, name, rollNo, gender, photo },
    );
    revalidatePath(`/admin/events/${eventId}`);
    revalidatePath("/admin");
    revalidatePath("/");
    return { ok: true, candidate: serializeCandidate(candidate) };
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteCandidateAction(input: {
  eventId: string;
  id: string;
}): Promise<CandidateActionResult<{ deletedId: string }>> {
  try {
    const session = await getServerSession();
    requireAdmin(session);
    const result = await deleteCandidate(
      { db: getDb(), storage: getObjectStorage(), session: session! },
      input,
    );
    revalidatePath(`/admin/events/${input.eventId}`);
    revalidatePath("/admin");
    revalidatePath("/");
    return { ok: true, ...result };
  } catch (error) {
    return toActionError(error);
  }
}
