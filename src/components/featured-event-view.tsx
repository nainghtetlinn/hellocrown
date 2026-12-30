import { Crown } from "lucide-react";
import type { ReactNode } from "react";
import { EventStatusBadge } from "@/components/event-status-badge";
import { AlreadyVotedPanel, VoteForm } from "@/components/vote-form";
import { VotingCountdown } from "@/components/voting-countdown";
import { getVotingTimingLabel } from "@/lib/events/datetime";
import type { FeaturedEventPublicView } from "@/lib/events/service";
import type { VotingStatus } from "@/lib/events/state-machine";

export type SerializedFeaturedEvent = Omit<
  FeaturedEventPublicView,
  "startsAt" | "endsAt" | "serverNow" | "status"
> & {
  endsAt: string | null;
  status: VotingStatus;
  serverNow: string;
};

function EventMark() {
  return (
    <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
      <Crown className="size-6" aria-hidden="true" />
    </div>
  );
}

function CenteredStatusShell({ children }: { children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <div className="flex max-w-md flex-col items-center gap-4">
        <EventMark />
        {children}
      </div>
    </main>
  );
}

function EmptyState() {
  return (
    <CenteredStatusShell>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        HelloCrown
      </h1>
      <p className="text-base text-muted-foreground">
        No voting event right now. Check back soon.
      </p>
    </CenteredStatusShell>
  );
}

function ClosedState({ event }: { event: SerializedFeaturedEvent }) {
  const endedLabel = getVotingTimingLabel(
    {
      isOpen: false,
      endsAt: event.endsAt ? new Date(event.endsAt) : null,
    },
    new Date(event.serverNow),
  );
  const description = endedLabel
    ? "Voting is closed and no longer accepting votes."
    : "Voting is currently closed. Check back soon.";

  return (
    <CenteredStatusShell>
      <EventStatusBadge status="closed" />
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        {event.name}
      </h1>
      <p className="text-base text-muted-foreground">{description}</p>
      {endedLabel ? (
        <p className="text-xs text-muted-foreground" suppressHydrationWarning>
          {endedLabel}
        </p>
      ) : null}
    </CenteredStatusShell>
  );
}

function EmptyTitlesState() {
  return (
    <section className="rounded-2xl border border-dashed bg-muted/20 px-6 py-12 text-center">
      <p className="text-sm text-muted-foreground">
        No titles with eligible candidates are available for voting right now.
      </p>
    </section>
  );
}

export function FeaturedEventView({
  event,
  hasVoted = false,
}: {
  event: SerializedFeaturedEvent | null;
  hasVoted?: boolean;
}) {
  if (!event) {
    return <EmptyState />;
  }

  if (event.status === "closed") {
    return <ClosedState event={event} />;
  }

  const showVoteForm = !hasVoted && event.titles.length > 0;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
      <header className="flex flex-col items-center gap-4 text-center">
        <EventMark />

        <div className="flex flex-col items-center gap-2">
          <EventStatusBadge status="open" />
          <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl">
            {event.name}
          </h1>
        </div>

        {!hasVoted && event.endsAt ? (
          <VotingCountdown
            label="Voting closes in"
            targetIso={event.endsAt}
            serverNowIso={event.serverNow}
          />
        ) : !hasVoted ? (
          <p className="text-sm text-muted-foreground">Voting is open now.</p>
        ) : null}
      </header>

      {hasVoted ? (
        <AlreadyVotedPanel eventName={event.name} />
      ) : showVoteForm ? (
        <VoteForm
          eventId={event.id}
          eventName={event.name}
          titles={event.titles}
        />
      ) : (
        <EmptyTitlesState />
      )}
    </main>
  );
}
