import { describe, expect, it } from "vitest";
import { isRosterLocked, resolveEventStatus } from "@/lib/events/state-machine";

const t = (iso: string) => new Date(iso);

const T_DURING = t("2026-12-01T11:00:00.000Z");
const T_END = t("2026-12-01T12:00:00.000Z");
const T_AFTER = t("2026-12-01T12:00:01.000Z");

describe("resolveEventStatus", () => {
  it("returns open when isOpen is true and endsAt is null", () => {
    expect(resolveEventStatus({ isOpen: true, endsAt: null }, T_DURING)).toBe(
      "open",
    );
  });

  it("returns open when isOpen is true and now is strictly before endsAt", () => {
    expect(resolveEventStatus({ isOpen: true, endsAt: T_END }, T_DURING)).toBe(
      "open",
    );
  });

  it("returns closed when isOpen is true and now is at or after endsAt", () => {
    expect(resolveEventStatus({ isOpen: true, endsAt: T_END }, T_END)).toBe(
      "closed",
    );
    expect(resolveEventStatus({ isOpen: true, endsAt: T_END }, T_AFTER)).toBe(
      "closed",
    );
  });

  it("returns closed when isOpen is false regardless of endsAt", () => {
    expect(resolveEventStatus({ isOpen: false, endsAt: null }, T_DURING)).toBe(
      "closed",
    );
    expect(resolveEventStatus({ isOpen: false, endsAt: T_END }, T_DURING)).toBe(
      "closed",
    );
    expect(resolveEventStatus({ isOpen: false, endsAt: T_END }, T_END)).toBe(
      "closed",
    );
    expect(resolveEventStatus({ isOpen: false, endsAt: T_END }, T_AFTER)).toBe(
      "closed",
    );
  });
});

describe("isRosterLocked", () => {
  it("locks roster only when effectively open", () => {
    expect(isRosterLocked({ isOpen: true, endsAt: null }, T_DURING)).toBe(true);
    expect(isRosterLocked({ isOpen: true, endsAt: T_END }, T_DURING)).toBe(
      true,
    );
    expect(isRosterLocked({ isOpen: true, endsAt: T_END }, T_END)).toBe(false);
    expect(isRosterLocked({ isOpen: true, endsAt: T_END }, T_AFTER)).toBe(
      false,
    );
    expect(isRosterLocked({ isOpen: false, endsAt: null }, T_DURING)).toBe(
      false,
    );
    expect(isRosterLocked({ isOpen: false, endsAt: T_END }, T_DURING)).toBe(
      false,
    );
  });
});
