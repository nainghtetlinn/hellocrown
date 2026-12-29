"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { getDb } from "@/db";
import { getVotedCookieName } from "@/lib/ballots/cookie";
import { extractClientIp } from "@/lib/ballots/ip";
import {
  type BallotChoiceInput,
  BallotError,
  type BallotErrorCode,
  submitBallot,
} from "@/lib/ballots/service";

export type SubmitBallotActionResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      code?: BallotErrorCode;
    };

export async function submitBallotAction(input: {
  eventId: string;
  choices: BallotChoiceInput[];
}): Promise<SubmitBallotActionResult> {
  try {
    const [cookieStore, requestHeaders] = await Promise.all([
      cookies(),
      headers(),
    ]);

    const hasVotedCookie = cookieStore.has(getVotedCookieName(input.eventId));
    const clientIp = extractClientIp(requestHeaders);

    const result = await submitBallot(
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
    if (error instanceof BallotError) {
      return {
        ok: false,
        error: error.message,
        code: error.code,
      };
    }
    console.error("Ballot submission failed:", error);
    return {
      ok: false,
      error:
        "Something went wrong while submitting your ballot. Please try again.",
    };
  }
}
