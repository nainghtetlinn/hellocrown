import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  FeaturedEventView,
  type SerializedFeaturedEvent,
} from "@/components/featured-event-view";
import {
  resolveVoteSubmissionFailure,
  STALE_ROSTER_ERROR_MESSAGE,
} from "@/components/vote-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
  }),
}));

const BASE_EVENT: SerializedFeaturedEvent = {
  id: "00000000-0000-4000-8000-000000000010",
  name: "2026-2027 Fresher Welcome",
  startsAt: "2026-12-01T14:00:00.000Z",
  endsAt: "2026-12-01T16:00:00.000Z",
  status: "scheduled",
  serverNow: "2026-12-01T12:00:00.000Z",
  titles: [
    {
      id: "00000000-0000-4000-8000-000000000020",
      name: "King",
      gender: "male",
      sortOrder: 0,
      candidates: [
        {
          id: "00000000-0000-4000-8000-000000000030",
          name: "Bob",
          rollNo: "1CS-2",
          photoUrl: "https://storage.test.local/bob.png",
        },
      ],
    },
  ],
};

function render(
  event: SerializedFeaturedEvent | null,
  hasVoted = false,
): string {
  return renderToStaticMarkup(
    createElement(FeaturedEventView, { event, hasVoted }),
  );
}

describe("FeaturedEventView", () => {
  it("renders a clean empty state when no Featured Event is configured", () => {
    const html = render(null);
    expect(html).toContain("No voting event right now");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<form");
  });

  it("renders countdown and preview-only Candidate cards when scheduled", () => {
    const html = render({ ...BASE_EVENT, status: "scheduled" });
    expect(html).toContain("Voting opens in");
    expect(html).toContain("02h 00m 00s");
    expect(html).toContain("Preview only");
    expect(html).toContain("King");
    expect(html).toContain("Bob");
    expect(html).toContain("1CS-2");
    expect(html).toContain("https://storage.test.local/bob.png");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("submit");
  });

  it("renders vote selection form with sticky progress indicator and disabled Submit button when open and not voted", () => {
    const html = render({
      ...BASE_EVENT,
      status: "open",
      serverNow: "2026-12-01T15:00:00.000Z",
    });
    const text = html.replace(/<[^>]+>/g, " ");
    expect(html).toContain("Voting closes in");
    expect(html).toContain("01h 00m 00s");
    expect(html).toContain("King");
    expect(html).toContain("Bob");
    expect(html).toContain('type="radio"');
    expect(html).toContain("0 / 1 title selected");
    expect(html).toContain("Submit Vote");
    expect(html).toContain('disabled=""');
    expect(html).not.toContain("Preview only");
    expect(text).not.toMatch(/remaining/i);
    expect(text).not.toMatch(/network/i);
    expect(text).not.toMatch(/\b3\b.*vote/i);
    expect(text).not.toMatch(/\bip\b/i);
  });

  it("renders already-voted confirmation with zero remaining-votes counter or IP-cap hint when hasVoted is true", () => {
    const html = render(
      {
        ...BASE_EVENT,
        status: "open",
        serverNow: "2026-12-01T15:00:00.000Z",
      },
      true,
    );
    const text = html.replace(/<[^>]+>/g, " ");
    expect(html).toContain("Thank you, you&#x27;ve already voted");
    expect(html).not.toContain("<form");
    expect(html).not.toContain('type="radio"');
    expect(html).not.toContain("Submit Vote");
    expect(text).not.toMatch(/remaining/i);
    expect(text).not.toMatch(/\bip\b/i);
    expect(text).not.toMatch(/network/i);
    expect(html).not.toContain("Voting closes in");
  });

  it("renders open state cleanly without countdown when endsAt is null", () => {
    const html = render({
      ...BASE_EVENT,
      status: "open",
      endsAt: null,
    });
    expect(html).toContain("Voting is open now.");
    expect(html).not.toContain("Voting closes in");
    expect(html).toContain("King");
    expect(html).toContain("Submit Vote");
  });

  it("renders non-voting states without Candidate cards for draft and closed", () => {
    const draftHtml = render({ ...BASE_EVENT, status: "draft" });
    expect(draftHtml).toContain("Voting is not currently open");
    expect(draftHtml).not.toContain("Bob");
    expect(draftHtml).not.toContain("Voting opens in");
    expect(draftHtml).not.toContain("<button");

    const closedHtml = render({
      ...BASE_EVENT,
      status: "closed",
      serverNow: "2026-12-01T16:30:00.000Z",
    });
    expect(closedHtml).toContain("Voting is closed");
    expect(closedHtml).toContain("Ended ");
    expect(closedHtml).not.toContain("Bob");
    expect(closedHtml).not.toContain("Voting closes in");
    expect(closedHtml).not.toContain("<button");

    const manuallyClosedEarlyHtml = render({
      ...BASE_EVENT,
      status: "closed",
      serverNow: "2026-12-01T15:00:00.000Z",
    });
    expect(manuallyClosedEarlyHtml).toContain("Voting is closed");
    expect(manuallyClosedEarlyHtml).not.toContain("Ended ");
  });

  it("shows a helpful empty message when there are no eligible Titles", () => {
    const scheduledEmpty = render({
      ...BASE_EVENT,
      status: "scheduled",
      titles: [],
    });
    expect(scheduledEmpty).toContain("Candidates have not been announced yet");

    const openEmpty = render({
      ...BASE_EVENT,
      status: "open",
      titles: [],
    });
    expect(openEmpty).toContain(
      "No titles with eligible candidates are available",
    );
  });
});

describe("resolveVoteSubmissionFailure", () => {
  it("returns the stale-roster refresh prompt and requests refresh for INCOMPLETE_VOTE and INVALID_CHOICE", () => {
    expect(
      resolveVoteSubmissionFailure({
        code: "INCOMPLETE_VOTE",
        error: "original incomplete error",
      }),
    ).toEqual({
      message: STALE_ROSTER_ERROR_MESSAGE,
      shouldRefresh: true,
    });

    expect(
      resolveVoteSubmissionFailure({
        code: "INVALID_CHOICE",
        error: "original invalid choice error",
      }),
    ).toEqual({
      message: STALE_ROSTER_ERROR_MESSAGE,
      shouldRefresh: true,
    });
  });

  it("refreshes on VOTING_CLOSED while preserving the server error message and skips refresh on other errors", () => {
    expect(
      resolveVoteSubmissionFailure({
        code: "VOTING_CLOSED",
        error: "Voting is closed.",
      }),
    ).toEqual({
      message: "Voting is closed.",
      shouldRefresh: true,
    });

    expect(
      resolveVoteSubmissionFailure({
        code: "IP_LIMIT_REACHED",
        error: "This network has reached the voting limit for this event.",
      }),
    ).toEqual({
      message: "This network has reached the voting limit for this event.",
      shouldRefresh: false,
    });
  });
});
