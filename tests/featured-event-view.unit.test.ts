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
  endsAt: "2026-12-01T16:00:00.000Z",
  status: "closed",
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

  it("renders neutral closed copy with Closed badge and no Ended caption or countdown when closed without endsAt", () => {
    const html = render({
      ...BASE_EVENT,
      status: "closed",
      endsAt: null,
      titles: [],
    });
    expect(html).toContain(">Closed<");
    expect(html).toContain("Voting is currently closed. Check back soon.");
    expect(html).not.toContain("Ended ");
    expect(html).not.toContain("no longer accepting votes");
    expect(html).not.toContain("Voting opens in");
    expect(html).not.toContain("Voting closes in");
    expect(html).not.toContain("Preview only");
    expect(html).not.toContain("Bob");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<form");
  });

  it("renders neutral closed copy without Ended caption when closed with a future endsAt", () => {
    const html = render({
      ...BASE_EVENT,
      status: "closed",
      endsAt: "2026-12-01T16:00:00.000Z",
      serverNow: "2026-12-01T12:00:00.000Z",
      titles: [],
    });
    expect(html).toContain(">Closed<");
    expect(html).toContain("Voting is currently closed. Check back soon.");
    expect(html).not.toContain("Ended ");
    expect(html).not.toContain("Voting opens in");
    expect(html).not.toContain("Voting closes in");
    expect(html).not.toContain("Preview only");
  });

  it("renders ended copy and Ended timestamp when closed automatically with endsAt at or before serverNow", () => {
    const afterEndHtml = render({
      ...BASE_EVENT,
      status: "closed",
      endsAt: "2026-12-01T16:00:00.000Z",
      serverNow: "2026-12-01T16:30:00.000Z",
      titles: [],
    });
    expect(afterEndHtml).toContain(">Closed<");
    expect(afterEndHtml).toContain(
      "Voting is closed and no longer accepting votes.",
    );
    expect(afterEndHtml).toContain("Ended ");
    expect(afterEndHtml).not.toContain("Bob");
    expect(afterEndHtml).not.toContain("Voting opens in");
    expect(afterEndHtml).not.toContain("Voting closes in");
    expect(afterEndHtml).not.toContain("<button");

    const exactBoundaryHtml = render({
      ...BASE_EVENT,
      status: "closed",
      endsAt: "2026-12-01T16:00:00.000Z",
      serverNow: "2026-12-01T16:00:00.000Z",
      titles: [],
    });
    expect(exactBoundaryHtml).toContain(
      "Voting is closed and no longer accepting votes.",
    );
    expect(exactBoundaryHtml).toContain("Ended ");
  });

  it("renders empty Title slot cards with closing countdown, sticky progress indicator, and disabled Submit button when open with future endsAt", () => {
    const html = render({
      ...BASE_EVENT,
      status: "open",
      serverNow: "2026-12-01T15:00:00.000Z",
    });
    const text = html.replace(/<[^>]+>/g, " ");
    expect(html).toContain(">Open<");
    expect(html).toContain("Voting closes in");
    expect(html).toContain("01h 00m 00s");
    expect(html).not.toContain("Voting opens in");
    expect(html).toContain("King");
    expect(html).toContain("Select candidate");
    expect(html).toContain("1 candidate");
    expect(html).not.toContain("Bob");
    expect(html).not.toContain('type="radio"');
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
    expect(html).toContain("Thank you for your vote");
    expect(html).toContain("has been submitted.");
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

  it("shows a helpful empty message when open with no eligible Titles", () => {
    const openEmpty = render({
      ...BASE_EVENT,
      status: "open",
      titles: [],
    });
    expect(openEmpty).toContain(
      "No titles with eligible candidates are available",
    );
    expect(openEmpty).not.toContain("Preview only");
    expect(openEmpty).not.toContain("Voting opens in");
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
