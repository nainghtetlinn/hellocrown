import { describe, expect, it } from "vitest";
import { isRosterLocked, resolveEventStatus } from "@/lib/events/state-machine";

const t = (iso: string) => new Date(iso);

const T_BEFORE = t("2026-12-01T09:59:59.000Z");
const T_START = t("2026-12-01T10:00:00.000Z");
const T_DURING = t("2026-12-01T11:00:00.000Z");
const T_END = t("2026-12-01T12:00:00.000Z");
const T_AFTER = t("2026-12-01T12:00:01.000Z");

describe("resolveEventStatus", () => {
  it("returns draft when manualState is null and no schedule is set", () => {
    expect(
      resolveEventStatus(
        {
          startsAt: null,
          endsAt: null,
          manualState: null,
        },
        T_DURING,
      ),
    ).toBe("draft");
  });

  it("returns scheduled before startsAt when manualState is null", () => {
    expect(
      resolveEventStatus(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: null,
        },
        T_BEFORE,
      ),
    ).toBe("scheduled");
  });

  it("returns open at and after startsAt until endsAt when manualState is null", () => {
    const input = {
      startsAt: T_START,
      endsAt: T_END,
      manualState: null as null,
      hasOpenedVoting: false,
    };

    expect(resolveEventStatus(input, T_START)).toBe("open");
    expect(resolveEventStatus(input, T_DURING)).toBe("open");
  });

  it("returns open after startsAt when no endsAt is set", () => {
    expect(
      resolveEventStatus(
        {
          startsAt: T_START,
          endsAt: null,
          manualState: null,
        },
        T_AFTER,
      ),
    ).toBe("open");
  });

  it("returns closed at and after endsAt even when startsAt is null", () => {
    const withStart = {
      startsAt: T_START,
      endsAt: T_END,
      manualState: null as null,
      hasOpenedVoting: false,
    };
    const withoutStart = {
      startsAt: null,
      endsAt: T_END,
      manualState: null as null,
      hasOpenedVoting: false,
    };

    expect(resolveEventStatus(withStart, T_END)).toBe("closed");
    expect(resolveEventStatus(withStart, T_AFTER)).toBe("closed");
    expect(resolveEventStatus(withoutStart, T_END)).toBe("closed");
    expect(resolveEventStatus(withoutStart, T_AFTER)).toBe("closed");
  });

  it("returns draft before endsAt when only endsAt is set and manualState is null", () => {
    expect(
      resolveEventStatus(
        {
          startsAt: null,
          endsAt: T_END,
          manualState: null,
        },
        T_DURING,
      ),
    ).toBe("draft");
  });

  it("returns closed when manualState is closed regardless of schedule", () => {
    expect(
      resolveEventStatus(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: "closed",
        },
        T_DURING,
      ),
    ).toBe("closed");
    expect(
      resolveEventStatus(
        {
          startsAt: null,
          endsAt: null,
          manualState: "closed",
        },
        T_BEFORE,
      ),
    ).toBe("closed");
  });

  it("returns open when manualState is open before startsAt or with no schedule", () => {
    expect(
      resolveEventStatus(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: "open",
        },
        T_BEFORE,
      ),
    ).toBe("open");
    expect(
      resolveEventStatus(
        {
          startsAt: null,
          endsAt: null,
          manualState: "open",
        },
        T_DURING,
      ),
    ).toBe("open");
  });

  it("returns closed when manualState is open and endsAt has been reached", () => {
    const input = {
      startsAt: T_START,
      endsAt: T_END,
      manualState: "open" as const,
      hasOpenedVoting: true,
    };

    expect(resolveEventStatus(input, T_END)).toBe("closed");
    expect(resolveEventStatus(input, T_AFTER)).toBe("closed");
  });
});

describe("isRosterLocked", () => {
  it("is unlocked for a draft or scheduled event with no ballots and never opened", () => {
    expect(
      isRosterLocked(
        {
          startsAt: null,
          endsAt: null,
          manualState: null,
          hasOpenedVoting: false,
          ballotCount: 0,
        },
        T_DURING,
      ),
    ).toBe(false);

    expect(
      isRosterLocked(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: null,
          hasOpenedVoting: false,
          ballotCount: 0,
        },
        T_BEFORE,
      ),
    ).toBe(false);
  });

  it("is unlocked when manually closed before startsAt with no ballots and never opened", () => {
    expect(
      isRosterLocked(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: "closed",
          hasOpenedVoting: false,
          ballotCount: 0,
        },
        T_BEFORE,
      ),
    ).toBe(false);
  });

  it("is unlocked when manually closed after startsAt if voting never opened and there are no ballots", () => {
    expect(
      isRosterLocked(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: "closed",
          hasOpenedVoting: false,
          ballotCount: 0,
        },
        T_DURING,
      ),
    ).toBe(false);
  });

  it("locks once hasOpenedVoting is true even if manually closed with zero ballots", () => {
    expect(
      isRosterLocked(
        {
          startsAt: null,
          endsAt: null,
          manualState: "closed",
          hasOpenedVoting: true,
          ballotCount: 0,
        },
        T_BEFORE,
      ),
    ).toBe(true);
  });

  it("locks when effective status is open", () => {
    expect(
      isRosterLocked(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: "open",
          hasOpenedVoting: false,
          ballotCount: 0,
        },
        T_BEFORE,
      ),
    ).toBe(true);
  });

  it("locks when ballotCount is greater than zero", () => {
    expect(
      isRosterLocked(
        {
          startsAt: null,
          endsAt: null,
          manualState: null,
          hasOpenedVoting: false,
          ballotCount: 1,
        },
        T_BEFORE,
      ),
    ).toBe(true);
  });

  it("locks once startsAt has passed and manualState is not closed, even after endsAt", () => {
    expect(
      isRosterLocked(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: null,
          hasOpenedVoting: false,
          ballotCount: 0,
        },
        T_START,
      ),
    ).toBe(true);

    expect(
      isRosterLocked(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: null,
          hasOpenedVoting: false,
          ballotCount: 0,
        },
        T_AFTER,
      ),
    ).toBe(true);

    expect(
      isRosterLocked(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: "open",
          hasOpenedVoting: false,
          ballotCount: 0,
        },
        T_AFTER,
      ),
    ).toBe(true);
  });
});
