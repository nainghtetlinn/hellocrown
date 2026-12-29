import { Crown, Eye } from "lucide-react";
import { CandidatePhoto } from "@/components/candidate-photo";
import { EventStatusBadge } from "@/components/event-status-badge";
import { GenderBadge } from "@/components/gender-badge";
import { VotingCountdown } from "@/components/voting-countdown";
import { formatEventDateTime } from "@/lib/events/datetime";
import type { EventStatus } from "@/lib/events/state-machine";
import type { Gender } from "@/lib/titles/constants";

export type SerializedPublicCandidate = {
  id: string;
  name: string;
  rollNo: string;
  photoUrl: string;
};

export type SerializedPublicTitle = {
  id: string;
  name: string;
  gender: Gender;
  sortOrder: number;
  candidates: SerializedPublicCandidate[];
};

export type SerializedFeaturedEvent = {
  id: string;
  name: string;
  startsAt: string | null;
  endsAt: string | null;
  status: EventStatus;
  serverNow: string;
  titles: SerializedPublicTitle[];
};

function EmptyState() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <div className="flex max-w-md flex-col items-center gap-4">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Crown className="size-6" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          HelloCrown
        </h1>
        <p className="text-base text-muted-foreground">
          No voting event right now. Check back soon.
        </p>
      </div>
    </main>
  );
}

function NonVotingState({ event }: { event: SerializedFeaturedEvent }) {
  const isDraft = event.status === "draft";
  const description = isDraft
    ? "Voting is not currently open. This event is still being prepared — check back soon."
    : "Voting is closed and no longer accepting ballots.";

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <div className="flex max-w-md flex-col items-center gap-4">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Crown className="size-6" aria-hidden="true" />
        </div>
        <EventStatusBadge status={event.status} />
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {event.name}
        </h1>
        <p className="text-base text-muted-foreground">{description}</p>
        {!isDraft && event.endsAt ? (
          <p className="text-xs text-muted-foreground" suppressHydrationWarning>
            Ended {formatEventDateTime(event.endsAt)}
          </p>
        ) : null}
      </div>
    </main>
  );
}

function TitleSections({
  titles,
  mode,
}: {
  titles: SerializedPublicTitle[];
  mode: "preview" | "open";
}) {
  if (titles.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed bg-muted/20 px-6 py-12 text-center">
        <p className="text-sm text-muted-foreground">
          {mode === "preview"
            ? "Candidates have not been announced yet. Check back before voting opens."
            : "No Titles with eligible Candidates are available for voting right now."}
        </p>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-10">
      {titles.map((title) => {
        const headingId = `title-heading-${title.id}`;
        const candidateCountLabel = `${title.candidates.length} ${
          title.candidates.length === 1 ? "Candidate" : "Candidates"
        }`;

        return (
          <section
            key={title.id}
            aria-labelledby={headingId}
            data-title-id={title.id}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2
                  id={headingId}
                  className="text-xl font-semibold tracking-tight"
                >
                  {title.name}
                </h2>
                <GenderBadge gender={title.gender} />
              </div>
              <span className="text-xs font-medium text-muted-foreground">
                {candidateCountLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4">
              {title.candidates.map((candidate) => (
                <article
                  key={candidate.id}
                  data-candidate-id={candidate.id}
                  className="flex flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm"
                >
                  <CandidatePhoto
                    src={candidate.photoUrl}
                    alt={`${candidate.name} (${candidate.rollNo})`}
                  />
                  <div className="flex flex-col gap-0.5 p-3">
                    <h3 className="truncate text-sm font-semibold leading-snug">
                      {candidate.name}
                    </h3>
                    <p className="truncate text-xs text-muted-foreground">
                      Roll No: {candidate.rollNo}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function FeaturedEventView({
  event,
}: {
  event: SerializedFeaturedEvent | null;
}) {
  if (!event) {
    return <EmptyState />;
  }

  if (event.status === "draft" || event.status === "closed") {
    return <NonVotingState event={event} />;
  }

  const isScheduled = event.status === "scheduled";

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
      <header className="flex flex-col items-center gap-4 text-center">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Crown className="size-6" aria-hidden="true" />
        </div>

        <div className="flex flex-col items-center gap-2">
          <EventStatusBadge status={event.status} />
          <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl">
            {event.name}
          </h1>
        </div>

        {isScheduled && event.startsAt ? (
          <VotingCountdown
            label="Voting opens in"
            targetIso={event.startsAt}
            serverNowIso={event.serverNow}
          />
        ) : null}

        {!isScheduled && event.endsAt ? (
          <VotingCountdown
            label="Voting closes in"
            targetIso={event.endsAt}
            serverNowIso={event.serverNow}
          />
        ) : !isScheduled ? (
          <p className="text-sm text-muted-foreground">Voting is open now.</p>
        ) : null}

        {isScheduled ? (
          <output className="inline-flex items-center gap-2 rounded-full border bg-muted/40 px-4 py-1.5 text-xs font-medium text-muted-foreground">
            <Eye className="size-3.5 shrink-0" aria-hidden="true" />
            Preview only — voting has not opened yet
          </output>
        ) : null}
      </header>

      <TitleSections
        titles={event.titles}
        mode={isScheduled ? "preview" : "open"}
      />
    </main>
  );
}
