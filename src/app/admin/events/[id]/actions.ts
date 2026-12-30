"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { AuthError, requireAdmin } from "@/lib/auth/admin-guard";
import { getServerSession } from "@/lib/auth/session";
import {
  type CandidatePhotoInput,
  CandidatePhotoValidationError,
  validateCandidatePhotoMetadata,
} from "@/lib/candidates/photo";
import {
  type SerializedCandidate,
  serializeCandidate,
} from "@/lib/candidates/serialize";
import {
  CandidateError,
  createCandidate,
  deleteCandidate,
  updateCandidate,
} from "@/lib/candidates/service";
import { type AdminEventResults, getEventResults } from "@/lib/events/results";
import { EventError } from "@/lib/events/service";
import { getObjectStorage } from "@/lib/storage/neon-s3";
import {
  createTitle,
  createTitles,
  deleteTitle,
  reorderTitles,
  TitleError,
  type TitleSummary,
  updateTitle,
} from "@/lib/titles/service";

export type RosterActionFailure = {
  ok: false;
  error: string;
  code?:
    | AuthError["code"]
    | EventError["code"]
    | TitleError["code"]
    | CandidateError["code"];
};

export type RosterActionResult<T = unknown> =
  | (T extends object ? { ok: true } & T : { ok: true })
  | RosterActionFailure;

export type TitleActionResult<T = unknown> = RosterActionResult<T>;
export type CandidateActionResult<T = unknown> = RosterActionResult<T>;

function toActionError(error: unknown): RosterActionFailure {
  if (
    error instanceof AuthError ||
    error instanceof EventError ||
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
): Promise<CandidatePhotoInput | undefined> {
  const value = formData.get(key);
  if (!(value instanceof File) || (value.size === 0 && value.name === "")) {
    if (required) {
      throw new CandidateError(
        "VALIDATION_ERROR",
        "Candidate photo is required",
      );
    }
    return undefined;
  }

  try {
    validateCandidatePhotoMetadata({
      size: value.size,
      contentType: value.type,
    });
  } catch (error) {
    if (error instanceof CandidatePhotoValidationError) {
      throw new CandidateError("VALIDATION_ERROR", error.message);
    }
    throw error;
  }

  const bytes = new Uint8Array(await value.arrayBuffer());
  return {
    body: bytes,
    contentType: value.type,
  };
}

async function runAdminRosterAction<T extends object>(
  fn: (
    session: NonNullable<Awaited<ReturnType<typeof getServerSession>>>,
  ) => Promise<{ eventId: string; data: T }>,
): Promise<RosterActionResult<T>> {
  try {
    const session = await getServerSession();
    requireAdmin(session);
    const { eventId, data } = await fn(session!);
    revalidatePath(`/admin/events/${eventId}`);
    revalidatePath("/admin");
    revalidatePath("/");
    return { ok: true, ...data } as RosterActionResult<T>;
  } catch (error) {
    return toActionError(error);
  }
}

export async function createTitleAction(input: {
  eventId: string;
  name: string;
  gender: string;
}): Promise<TitleActionResult<{ title: TitleSummary }>> {
  return runAdminRosterAction(async (session) => {
    const title = await createTitle({ db: getDb(), session }, input);
    return { eventId: input.eventId, data: { title } };
  });
}

export async function createTitlesAction(input: {
  eventId: string;
  titles: Array<{ name: string; gender: string }>;
}): Promise<TitleActionResult<{ titles: TitleSummary[] }>> {
  return runAdminRosterAction(async (session) => {
    const createdTitles = await createTitles({ db: getDb(), session }, input);
    return { eventId: input.eventId, data: { titles: createdTitles } };
  });
}

export async function updateTitleAction(input: {
  eventId: string;
  id: string;
  name?: string;
  gender?: string;
}): Promise<TitleActionResult<{ title: TitleSummary }>> {
  return runAdminRosterAction(async (session) => {
    const title = await updateTitle({ db: getDb(), session }, input);
    return { eventId: input.eventId, data: { title } };
  });
}

export async function reorderTitlesAction(input: {
  eventId: string;
  orderedIds: string[];
}): Promise<TitleActionResult<{ titles: TitleSummary[] }>> {
  return runAdminRosterAction(async (session) => {
    const titles = await reorderTitles({ db: getDb(), session }, input);
    return { eventId: input.eventId, data: { titles } };
  });
}

export async function deleteTitleAction(input: {
  eventId: string;
  id: string;
}): Promise<TitleActionResult<{ deletedId: string }>> {
  return runAdminRosterAction(async (session) => {
    const result = await deleteTitle({ db: getDb(), session }, input);
    return { eventId: input.eventId, data: result };
  });
}

export async function createCandidateAction(
  formData: FormData,
): Promise<CandidateActionResult<{ candidate: SerializedCandidate }>> {
  return runAdminRosterAction(async (session) => {
    const eventId = readFormText(formData, "eventId");
    const name = readFormText(formData, "name");
    const rollNo = readFormText(formData, "rollNo");
    const gender = readFormText(formData, "gender");
    const photo = await readFormPhoto(formData, "photo", true);

    const candidate = await createCandidate(
      { db: getDb(), storage: getObjectStorage(), session },
      { eventId, name, rollNo, gender, photo: photo! },
    );
    return { eventId, data: { candidate: serializeCandidate(candidate) } };
  });
}

export async function updateCandidateAction(
  formData: FormData,
): Promise<CandidateActionResult<{ candidate: SerializedCandidate }>> {
  return runAdminRosterAction(async (session) => {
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
      { db: getDb(), storage: getObjectStorage(), session },
      { eventId, id, name, rollNo, gender, photo },
    );
    return { eventId, data: { candidate: serializeCandidate(candidate) } };
  });
}

export async function deleteCandidateAction(input: {
  eventId: string;
  id: string;
}): Promise<CandidateActionResult<{ deletedId: string }>> {
  return runAdminRosterAction(async (session) => {
    const result = await deleteCandidate(
      { db: getDb(), storage: getObjectStorage(), session },
      input,
    );
    return { eventId: input.eventId, data: result };
  });
}

export async function getEventResultsAction(input: {
  eventId: string;
}): Promise<RosterActionResult<{ results: AdminEventResults }>> {
  try {
    const session = await getServerSession();
    requireAdmin(session);
    const results = await getEventResults(
      { db: getDb(), session: session! },
      input,
    );
    return { ok: true, results };
  } catch (error) {
    return toActionError(error);
  }
}
