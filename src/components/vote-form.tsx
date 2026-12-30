"use client";

import { cn } from "cn";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { submitVoteAction } from "@/app/actions";
import { CandidatePhoto } from "@/components/candidate-photo";
import { CandidatePickerDialog } from "@/components/candidate-picker-dialog";
import { Button } from "@/components/ui/button";
import type { PublicTitle } from "@/lib/events/service";
import type { VoteErrorCode } from "@/lib/votes/service";

export const STALE_ROSTER_ERROR_MESSAGE =
  "The candidate or title list has changed. Please refresh and review your selections before submitting.";

export function resolveVoteSubmissionFailure(result: {
  error: string;
  code?: VoteErrorCode;
}): { message: string; shouldRefresh: boolean } {
  if (result.code === "INCOMPLETE_VOTE" || result.code === "INVALID_CHOICE") {
    return {
      message: STALE_ROSTER_ERROR_MESSAGE,
      shouldRefresh: true,
    };
  }
  return {
    message: result.error,
    shouldRefresh: result.code === "VOTING_CLOSED",
  };
}

function formatCandidateCount(count: number): string {
  return `${count} ${count === 1 ? "candidate" : "candidates"}`;
}

export function AlreadyVotedPanel({ eventName }: { eventName: string }) {
  return (
    <section
      aria-live="polite"
      className="mx-auto flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border bg-card px-6 py-12 text-center text-card-foreground shadow-sm"
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
        <CheckCircle2 className="size-6" aria-hidden="true" />
      </div>
      <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
        Thank you, you&apos;ve already voted
      </h2>
      <p className="text-sm text-muted-foreground">
        Your vote for {eventName} has been recorded.
      </p>
    </section>
  );
}

export function VoteForm({
  eventId,
  eventName,
  titles,
}: {
  eventId: string;
  eventName: string;
  titles: PublicTitle[];
}) {
  const router = useRouter();
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [openTitleId, setOpenTitleId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [isPending, startTransition] = useTransition();

  if (submitted) {
    return <AlreadyVotedPanel eventName={eventName} />;
  }

  const validSelections: Record<string, string> = {};
  for (const title of titles) {
    const selectedId = selections[title.id];
    if (
      selectedId &&
      title.candidates.some((candidate) => candidate.id === selectedId)
    ) {
      validSelections[title.id] = selectedId;
    }
  }

  const totalTitles = titles.length;
  const selectedCount = Object.keys(validSelections).length;
  const isComplete = totalTitles > 0 && selectedCount === totalTitles;
  const progressPercent =
    totalTitles > 0 ? Math.round((selectedCount / totalTitles) * 100) : 0;

  const openTitle = openTitleId
    ? (titles.find((title) => title.id === openTitleId) ?? null)
    : null;

  const gridClass =
    totalTitles === 1
      ? "mx-auto max-w-sm grid-cols-1"
      : totalTitles === 2
        ? "mx-auto max-w-2xl grid-cols-1 sm:grid-cols-2"
        : "mx-auto max-w-3xl grid-cols-1 sm:grid-cols-2";

  function handleSelect(titleId: string, candidateId: string) {
    setError(null);
    setSelections((prev) => ({ ...prev, [titleId]: candidateId }));
    setOpenTitleId(null);
  }

  function handleRemove(titleId: string) {
    setError(null);
    setSelections((prev) => {
      const next = { ...prev };
      delete next[titleId];
      return next;
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isComplete || isPending) {
      return;
    }

    setError(null);
    const choices = titles.map((title) => ({
      titleId: title.id,
      candidateId: validSelections[title.id],
    }));

    startTransition(async () => {
      const result = await submitVoteAction({ eventId, choices });

      if (result.ok || result.code === "ALREADY_VOTED") {
        setSubmitted(true);
        router.refresh();
        return;
      }

      const failure = resolveVoteSubmissionFailure(result);
      setError(failure.message);
      if (failure.shouldRefresh) {
        router.refresh();
      }
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-10 pb-36 sm:pb-24"
    >
      <div className={cn("grid w-full gap-5", gridClass)}>
        {titles.map((title) => {
          const headingId = `title-heading-${title.id}`;
          const selectedCandidateId = validSelections[title.id];
          const selectedCandidate = title.candidates.find(
            (candidate) => candidate.id === selectedCandidateId,
          );

          return (
            <fieldset
              key={title.id}
              aria-labelledby={headingId}
              data-title-id={title.id}
              data-selected-candidate-id={selectedCandidate?.id ?? ""}
              disabled={isPending}
              className="min-w-0 border-0 p-0"
            >
              {selectedCandidate ? (
                <div className="group relative aspect-square w-full overflow-hidden rounded-2xl border border-primary/30 bg-card shadow-sm transition-shadow hover:shadow-md">
                  <button
                    type="button"
                    onClick={() => setOpenTitleId(title.id)}
                    aria-label={`Change ${title.name} candidate (${selectedCandidate.name})`}
                    className="absolute inset-0 size-full cursor-pointer text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60"
                  >
                    <CandidatePhoto
                      src={selectedCandidate.photoUrl}
                      alt={`${selectedCandidate.name} (${selectedCandidate.rollNo})`}
                      className="size-full object-cover object-[center_20%] transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/35"
                    />
                  </button>

                  <div className="pointer-events-none absolute inset-x-4 top-4 flex items-center gap-2">
                    <h2
                      id={headingId}
                      className="truncate rounded-full bg-black/60 px-3 py-1 text-sm font-semibold text-white backdrop-blur-sm"
                    >
                      {title.name}
                    </h2>
                  </div>

                  <div className="pointer-events-none absolute inset-x-4 bottom-4 flex items-end justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-0.5 text-white">
                      <span className="truncate text-lg font-semibold leading-tight">
                        {selectedCandidate.name}
                      </span>
                      <span className="truncate text-xs text-white/80">
                        {selectedCandidate.rollNo}
                      </span>
                    </div>

                    <div className="pointer-events-auto flex shrink-0 items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setOpenTitleId(title.id)}
                        className="bg-white/95 text-zinc-900 hover:bg-white"
                      >
                        Change
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        onClick={() => handleRemove(title.id)}
                        aria-label={`Remove ${title.name} selection`}
                        title="Remove"
                        className="border border-white/25 bg-white/15 text-white backdrop-blur-sm hover:border-transparent hover:bg-destructive/90 hover:text-white"
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setOpenTitleId(title.id)}
                  className={cn(
                    "group flex aspect-square w-full cursor-pointer flex-col justify-between rounded-2xl border border-dashed border-border bg-gradient-to-br from-primary/10 via-muted/40 to-muted/70 p-5 text-left transition-all",
                    "hover:border-primary hover:from-primary/15 hover:shadow-sm",
                    "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    isPending && "cursor-not-allowed opacity-70",
                  )}
                >
                  <div className="flex w-full items-center gap-2">
                    <h2
                      id={headingId}
                      className="truncate text-xl font-semibold tracking-tight"
                    >
                      {title.name}
                    </h2>
                  </div>

                  <div className="flex w-full items-end justify-between gap-3">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-base font-semibold text-foreground">
                        Select candidate
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatCandidateCount(title.candidates.length)}
                      </span>
                    </div>

                    <span
                      aria-hidden="true"
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground transition-transform group-hover:translate-x-0.5"
                    >
                      Browse
                      <ArrowRight className="size-3.5" />
                    </span>
                  </div>
                </button>
              )}
            </fieldset>
          );
        })}
      </div>

      <CandidatePickerDialog
        title={openTitle}
        selectedCandidateId={
          openTitle ? validSelections[openTitle.id] : undefined
        }
        onSelect={handleSelect}
        onClose={() => setOpenTitleId(null)}
      />

      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            {error ? (
              <p
                role="alert"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-destructive"
              >
                <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </p>
            ) : null}

            <div className="flex items-center justify-between gap-3 text-xs sm:justify-start">
              <span className="font-semibold tabular-nums">
                {selectedCount} / {totalTitles}{" "}
                {totalTitles === 1 ? "title" : "titles"} selected
              </span>
              <span className="text-muted-foreground">
                {isComplete ? "Ready to submit" : "Select all titles to submit"}
              </span>
            </div>

            <div
              role="progressbar"
              aria-label="Vote selection progress"
              aria-valuenow={selectedCount}
              aria-valuemin={0}
              aria-valuemax={totalTitles}
              className="h-1.5 w-full overflow-hidden rounded-full bg-muted sm:max-w-xs"
            >
              <div
                className="h-full rounded-full bg-primary transition-all duration-200"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={!isComplete || isPending}
            className="w-full sm:w-auto sm:min-w-40"
          >
            {isPending ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" />
                Submitting…
              </>
            ) : (
              "Submit Vote"
            )}
          </Button>
        </div>
      </div>
    </form>
  );
}
