import { describe, expect, it } from "vitest";
import {
  buildVotedCookie,
  getVotedCookieName,
  VOTED_COOKIE_MAX_AGE_SECONDS,
} from "@/lib/ballots/cookie";
import { extractClientIp } from "@/lib/ballots/ip";

describe("extractClientIp", () => {
  it("extracts the first hop from x-forwarded-for and trims whitespace", () => {
    const headers = new Headers({
      "x-forwarded-for": " 203.0.113.42 , 198.51.100.1, 10.0.0.1",
      "x-real-ip": "192.0.2.5",
    });

    expect(extractClientIp(headers)).toBe("203.0.113.42");
  });

  it("skips empty leading hops in x-forwarded-for", () => {
    const headers = new Headers({
      "x-forwarded-for": " , 203.0.113.99, 10.0.0.2",
    });

    expect(extractClientIp(headers)).toBe("203.0.113.99");
  });

  it("falls back to x-real-ip when x-forwarded-for is missing or blank", () => {
    const headers = new Headers({
      "x-forwarded-for": "   ,  ",
      "x-real-ip": " 198.51.100.77 ",
    });

    expect(extractClientIp(headers)).toBe("198.51.100.77");
  });

  it("supports IPv6 addresses and falls back to unknown when no header is present", () => {
    const ipv6Headers = new Headers({
      "x-forwarded-for": "2001:db8::1, 10.0.0.1",
    });
    expect(extractClientIp(ipv6Headers)).toBe("2001:db8::1");

    expect(extractClientIp(new Headers())).toBe("unknown");
  });
});

describe("voted cookie helpers", () => {
  const eventA = "11111111-1111-4111-8111-111111111111";
  const eventB = "22222222-2222-4222-8222-222222222222";

  it("scopes cookie names uniquely per Event", () => {
    expect(getVotedCookieName(eventA)).toBe(`hc_voted_${eventA}`);
    expect(getVotedCookieName(eventA)).not.toBe(getVotedCookieName(eventB));
  });

  it("builds an HttpOnly SameSite=Lax cookie descriptor with an opaque token", () => {
    const cookie = buildVotedCookie(eventA, { secure: true });

    expect(cookie.name).toBe(`hc_voted_${eventA}`);
    expect(cookie.value.length).toBeGreaterThan(0);
    expect(cookie.options).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      path: "/",
      maxAge: VOTED_COOKIE_MAX_AGE_SECONDS,
    });
  });

  it("generates distinct opaque tokens for each call", () => {
    const first = buildVotedCookie(eventA, { secure: false });
    const second = buildVotedCookie(eventA, { secure: false });
    expect(first.value).not.toBe(second.value);
    expect(first.options.secure).toBe(false);
  });
});
