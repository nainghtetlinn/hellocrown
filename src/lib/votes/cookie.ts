import { randomUUID } from "node:crypto";

export const VOTED_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export type VotedCookieOptions = {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
};

export type VotedCookie = {
  name: string;
  value: string;
  options: VotedCookieOptions;
};

export function getVotedCookieName(eventId: string): string {
  return `hc_voted_${eventId}`;
}

export function buildVotedCookie(
  eventId: string,
  options?: { secure?: boolean },
): VotedCookie {
  const secure = options?.secure ?? process.env.NODE_ENV === "production";
  return {
    name: getVotedCookieName(eventId),
    value: randomUUID(),
    options: {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: VOTED_COOKIE_MAX_AGE_SECONDS,
    },
  };
}
