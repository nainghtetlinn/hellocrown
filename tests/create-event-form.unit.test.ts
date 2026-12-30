import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CreateEventForm } from "@/app/admin/create/create-event-form";
import {
  formatEventDateTime,
  getVotingTimingLabel,
} from "@/lib/events/datetime";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("@/app/admin/events/actions", () => ({
  createEventAction: vi.fn(),
}));

describe("CreateEventForm", () => {
  it("renders Basics and Titles sections without voting schedule or datetime inputs", () => {
    const html = renderToStaticMarkup(createElement(CreateEventForm));

    expect(html).toContain("Basics");
    expect(html).toContain("Event name");
    expect(html).toContain("Titles");
    expect(html).toContain("King");
    expect(html).toContain("Add custom");
    expect(html).toContain("Create Event");

    expect(html).not.toContain("Voting schedule");
    expect(html).not.toContain('type="datetime-local"');
    expect(html).not.toContain('name="startsAt"');
    expect(html).not.toContain('name="endsAt"');
    expect(html).not.toContain("Draft");
    expect(html).toContain(">02<");
    expect(html).not.toContain(">03<");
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
