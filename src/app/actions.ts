"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { getDb } from "@/db";
import { getVotedCookieName } from "@/lib/votes/cookie";
import { extractClientIp } from "@/lib/votes/ip";
import {
  submitVote,
  type VoteChoiceInput,
  VoteError,
  type VoteErrorCode,
} from "@/lib/votes/service";

export type SubmitVoteActionResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      code?: VoteErrorCode;
    };

export async function submitVoteAction(input: {
  eventId: string;
  choices: VoteChoiceInput[];
}): Promise<SubmitVoteActionResult> {
  try {
    const [cookieStore, requestHeaders] = await Promise.all([
      cookies(),
      headers(),
    ]);

    const hasVotedCookie = cookieStore.has(getVotedCookieName(input.eventId));
    const clientIp = extractClientIp(requestHeaders);

    const result = await submitVote(
      {
        db: getDb(),
        now: new Date(),
        clientIp,
        hasVotedCookie,
      },
      {
        eventId: input.eventId,
        choices: input.choices,
      },
    );

    cookieStore.set(
      result.votedCookie.name,
      result.votedCookie.value,
      result.votedCookie.options,
    );

    revalidatePath("/admin");
    revalidatePath(`/admin/events/${result.eventId}`);

    return { ok: true };
  } catch (error) {
    if (error instanceof VoteError) {
      return {
        ok: false,
        error: error.message,
        code: error.code,
      };
    }
    console.error("Vote submission failed:", error);
    return {
      ok: false,
      error:
        "Something went wrong while submitting your vote. Please try again.",
    };
  }
}
