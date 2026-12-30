import { describe, expect, it } from "vitest";
import {
  isRosterLocked,
  isVotingRosterLocked,
  resolveEventStatus,
  resolveVotingStatus,
} from "@/lib/events/state-machine";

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
    };
    const withoutStart = {
      startsAt: null,
      endsAt: T_END,
      manualState: null as null,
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
    };

    expect(resolveEventStatus(input, T_END)).toBe("closed");
    expect(resolveEventStatus(input, T_AFTER)).toBe("closed");
  });
});

describe("isRosterLocked", () => {
  it("is unlocked for draft and scheduled events", () => {
    expect(
      isRosterLocked(
        {
          startsAt: null,
          endsAt: null,
          manualState: null,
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
        },
        T_BEFORE,
      ),
    ).toBe(false);
  });

  it("is unlocked for closed events (manual close before/during/after window or endsAt reached)", () => {
    expect(
      isRosterLocked(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: "closed",
        },
        T_BEFORE,
      ),
    ).toBe(false);

    expect(
      isRosterLocked(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: "closed",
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
        },
        T_END,
      ),
    ).toBe(false);

    expect(
      isRosterLocked(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: "open",
        },
        T_AFTER,
      ),
    ).toBe(false);
  });

  it("is locked when resolved status is open (manual open or inside scheduled window)", () => {
    expect(
      isRosterLocked(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: "open",
        },
        T_BEFORE,
      ),
    ).toBe(true);

    expect(
      isRosterLocked(
        {
          startsAt: null,
          endsAt: null,
          manualState: "open",
        },
        T_DURING,
      ),
    ).toBe(true);

    expect(
      isRosterLocked(
        {
          startsAt: T_START,
          endsAt: T_END,
          manualState: null,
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
        },
        T_DURING,
      ),
    ).toBe(true);
  });
});

describe("resolveVotingStatus (two-state lifecycle)", () => {
  it("returns open when isOpen is true and endsAt is null", () => {
    expect(resolveVotingStatus({ isOpen: true, endsAt: null }, T_DURING)).toBe(
      "open",
    );
  });

  it("returns open when isOpen is true and now is strictly before endsAt", () => {
    expect(resolveVotingStatus({ isOpen: true, endsAt: T_END }, T_DURING)).toBe(
      "open",
    );
  });

  it("returns closed when isOpen is true and now is at or after endsAt", () => {
    expect(resolveVotingStatus({ isOpen: true, endsAt: T_END }, T_END)).toBe(
      "closed",
    );
    expect(resolveVotingStatus({ isOpen: true, endsAt: T_END }, T_AFTER)).toBe(
      "closed",
    );
  });

  it("returns closed when isOpen is false regardless of endsAt", () => {
    expect(resolveVotingStatus({ isOpen: false, endsAt: null }, T_DURING)).toBe(
      "closed",
    );
    expect(
      resolveVotingStatus({ isOpen: false, endsAt: T_END }, T_DURING),
    ).toBe("closed");
    expect(resolveVotingStatus({ isOpen: false, endsAt: T_END }, T_END)).toBe(
      "closed",
    );
    expect(resolveVotingStatus({ isOpen: false, endsAt: T_END }, T_AFTER)).toBe(
      "closed",
    );
  });
});

describe("isVotingRosterLocked (two-state lifecycle)", () => {
  it("locks roster only when effectively open", () => {
    expect(isVotingRosterLocked({ isOpen: true, endsAt: null }, T_DURING)).toBe(
      true,
    );
    expect(
      isVotingRosterLocked({ isOpen: true, endsAt: T_END }, T_DURING),
    ).toBe(true);
    expect(isVotingRosterLocked({ isOpen: true, endsAt: T_END }, T_END)).toBe(
      false,
    );
    expect(isVotingRosterLocked({ isOpen: true, endsAt: T_END }, T_AFTER)).toBe(
      false,
    );
    expect(
      isVotingRosterLocked({ isOpen: false, endsAt: null }, T_DURING),
    ).toBe(false);
    expect(
      isVotingRosterLocked({ isOpen: false, endsAt: T_END }, T_DURING),
    ).toBe(false);
  });
});
