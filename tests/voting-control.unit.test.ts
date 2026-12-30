import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  type SerializedVotingEvent,
  VotingControl,
} from "@/app/admin/events/[id]/voting-control";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
  }),
}));

vi.mock("@/app/admin/events/actions", () => ({
  openEventVotingAction: vi.fn(),
  closeEventVotingAction: vi.fn(),
  updateEventEndsAtAction: vi.fn(),
}));

const SERVER_NOW = "2026-12-01T12:00:00.000Z";
const PAST_END = "2026-12-01T11:00:00.000Z";
const FUTURE_END = "2026-12-01T15:00:00.000Z";

function renderControl(event: SerializedVotingEvent): string {
  return renderToStaticMarkup(createElement(VotingControl, { event }));
}

describe("VotingControl", () => {
  it("renders a single Closed badge, neutral prompt, and Start Voting button with no end-time input when closed without end time", () => {
    const html = renderControl({
      id: "00000000-0000-4000-8000-000000000010",
      endsAt: null,
      status: "closed",
      serverNow: SERVER_NOW,
    });

    expect(html).toContain("Voting Control");
    expect(html).toContain(">Closed<");
    expect(html).toContain(
      "Voting is currently closed. Start voting when Candidates and Titles are ready.",
    );
    expect(html).toContain("Start Voting");
    expect(html).not.toContain('type="datetime-local"');
    expect(html).not.toContain("Manual override");
    expect(html).not.toContain("Following schedule");
    expect(html).not.toContain("Voting ended automatically");
    expect(html).not.toContain("Close Voting");
  });

  it("shows automatic end timestamp when closed with a past end time while hiding end-time inputs", () => {
    const html = renderControl({
      id: "00000000-0000-4000-8000-000000000010",
      endsAt: PAST_END,
      status: "closed",
      serverNow: SERVER_NOW,
    });

    expect(html).toContain(">Closed<");
    expect(html).toContain("Voting ended automatically at ");
    expect(html).toContain("Start Voting");
    expect(html).not.toContain('type="datetime-local"');
    expect(html).not.toContain("Manual override");
    expect(html).not.toContain("Close Voting");
  });

  it("renders Open badge, auto-close time, Edit end time, Clear, and Close Voting when open with a future end time", () => {
    const html = renderControl({
      id: "00000000-0000-4000-8000-000000000010",
      endsAt: FUTURE_END,
      status: "open",
      serverNow: SERVER_NOW,
    });

    expect(html).toContain(">Open<");
    expect(html).toContain("Closes automatically at ");
    expect(html).toContain("Edit end time");
    expect(html).toContain("Clear");
    expect(html).toContain("Close Voting");
    expect(html).not.toContain("Start Voting");
    expect(html).not.toContain("Manual override");
    expect(html).not.toContain("No end time");
  });

  it("renders Open badge, manual-close message, Set end time, and Close Voting without Clear when open with no end time", () => {
    const html = renderControl({
      id: "00000000-0000-4000-8000-000000000010",
      endsAt: null,
      status: "open",
      serverNow: SERVER_NOW,
    });

    expect(html).toContain(">Open<");
    expect(html).toContain("No end time — close manually");
    expect(html).toContain("Set end time");
    expect(html).toContain("Close Voting");
    expect(html).not.toContain("Clear");
    expect(html).not.toContain("Start Voting");
    expect(html).not.toContain("Manual override");
  });
});
