import { describe, expect, it } from "vitest";
import {
  computeClockOffsetMs,
  formatCountdown,
  getRemainingMs,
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
