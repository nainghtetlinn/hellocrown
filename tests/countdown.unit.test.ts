import { describe, expect, it } from "vitest";
import {
  computeClockOffsetMs,
  formatCountdown,
  formatEventDateTime,
  getRemainingMs,
  getVotingTimingLabel,
  validateFutureEndTimeInput,
} from "@/lib/events/datetime";

describe("countdown helpers", () => {
  it("computes server clock offset and drift-adjusted remaining time", () => {
    const serverNowIso = "2026-12-01T12:00:00.000Z";
    const targetIso = "2026-12-01T12:05:00.000Z";
    // Client clock is 10 minutes ahead of server
    const clientNowMs = Date.parse("2026-12-01T12:10:00.000Z");

    const offsetMs = computeClockOffsetMs(serverNowIso, clientNowMs);
    expect(offsetMs).toBe(-10 * 60 * 1000);
    expect(getRemainingMs(targetIso, clientNowMs, offsetMs)).toBe(
      5 * 60 * 1000,
    );
    expect(
      getRemainingMs(targetIso, clientNowMs + 6 * 60 * 1000, offsetMs),
    ).toBe(0);
  });

  it("formats remaining durations cleanly across days, hours, minutes, and seconds", () => {
    expect(formatCountdown(0)).toBe("00m 00s");
    expect(formatCountdown(-5000)).toBe("00m 00s");
    expect(formatCountdown(500)).toBe("00m 01s");
    expect(formatCountdown(65_000)).toBe("01m 05s");
    expect(formatCountdown((2 * 3600 + 3 * 60 + 4) * 1000)).toBe("02h 03m 04s");
    expect(formatCountdown((3 * 86_400 + 4 * 3600 + 5 * 60 + 6) * 1000)).toBe(
      "3d 04h 05m 06s",
    );
  });
});

describe("validateFutureEndTimeInput", () => {
  const now = new Date("2026-12-01T12:00:00.000Z");

  it("accepts blank input and null ISO", () => {
    expect(validateFutureEndTimeInput("", null, now)).toBeNull();
    expect(validateFutureEndTimeInput("   ", null, now)).toBeNull();
  });

  it("accepts a future end time strictly after now", () => {
    expect(
      validateFutureEndTimeInput(
        "2026-12-01T12:00:01",
        "2026-12-01T12:00:01.000Z",
        now,
      ),
    ).toBeNull();
  });

  it("rejects unparseable dates when input is non-blank", () => {
    expect(validateFutureEndTimeInput("not-a-date", null, now)).toBe(
      "End time must be a valid date.",
    );
    expect(validateFutureEndTimeInput("bad", "not-an-iso", now)).toBe(
      "End time must be a valid date.",
    );
  });

  it("rejects timestamps equal to or before now", () => {
    expect(
      validateFutureEndTimeInput(
        "2026-12-01T12:00:00",
        "2026-12-01T12:00:00.000Z",
        now,
      ),
    ).toBe("End time must be in the future.");
    expect(
      validateFutureEndTimeInput(
        "2026-12-01T11:59:59",
        "2026-12-01T11:59:59.000Z",
        now,
      ),
    ).toBe("End time must be in the future.");
  });
});

describe("getVotingTimingLabel", () => {
  const now = new Date("2026-12-01T12:00:00.000Z");
  const futureEnd = new Date("2026-12-01T15:00:00.000Z");
  const pastEnd = new Date("2026-12-01T11:00:00.000Z");

  it("formats concise timing copy for open and closed Events", () => {
    expect(getVotingTimingLabel({ isOpen: true, endsAt: futureEnd }, now)).toBe(
      `Closes ${formatEventDateTime(futureEnd.toISOString())}`,
    );
    expect(getVotingTimingLabel({ isOpen: true, endsAt: null }, now)).toBe(
      "Ends manually",
    );
    expect(getVotingTimingLabel({ isOpen: true, endsAt: pastEnd }, now)).toBe(
      `Ended ${formatEventDateTime(pastEnd.toISOString())}`,
    );
    expect(getVotingTimingLabel({ isOpen: true, endsAt: now }, now)).toBe(
      `Ended ${formatEventDateTime(now.toISOString())}`,
    );
    expect(getVotingTimingLabel({ isOpen: false, endsAt: pastEnd }, now)).toBe(
      `Ended ${formatEventDateTime(pastEnd.toISOString())}`,
    );
    expect(
      getVotingTimingLabel({ isOpen: false, endsAt: null }, now),
    ).toBeNull();
    expect(
      getVotingTimingLabel({ isOpen: false, endsAt: futureEnd }, now),
    ).toBeNull();
  });
});
