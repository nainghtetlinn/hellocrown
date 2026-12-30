"use client";

import { cn } from "cn";
import { AlertCircle, Check, CheckCircle2, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { submitVoteAction } from "@/app/actions";
import { CandidatePhoto } from "@/components/candidate-photo";
import { GenderBadge } from "@/components/gender-badge";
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

  function handleSelect(titleId: string, candidateId: string) {
    setError(null);
    setSelections((prev) => ({ ...prev, [titleId]: candidateId }));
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
      <div className="flex flex-col gap-10">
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
              disabled={isPending}
              className="flex flex-col gap-4 border-0 p-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <legend
                    id={headingId}
                    className="text-xl font-semibold tracking-tight"
                  >
                    {title.name}
                  </legend>
                  <GenderBadge gender={title.gender} />
                </div>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 text-xs font-medium",
                    selectedCandidate
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-muted-foreground",
                  )}
                >
                  {selectedCandidate ? (
                    <>
                      <Check className="size-3.5" aria-hidden="true" />
                      {selectedCandidate.name}
                    </>
                  ) : (
                    "Select 1 candidate"
                  )}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4">
                {title.candidates.map((candidate) => {
                  const isSelected = selectedCandidateId === candidate.id;
                  const inputId = `choice-${title.id}-${candidate.id}`;

                  return (
                    <label
                      key={candidate.id}
                      htmlFor={inputId}
                      data-candidate-id={candidate.id}
                      data-selected={isSelected ? "true" : "false"}
                      className={cn(
                        "group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm transition-all",
                        "focus-within:ring-[3px] focus-within:ring-ring/50",
                        isSelected
                          ? "border-primary ring-2 ring-primary/30"
                          : "hover:border-primary/50 hover:shadow-md",
                        isPending && "cursor-not-allowed opacity-70",
                      )}
                    >
                      <input
                        id={inputId}
                        type="radio"
                        name={`title-${title.id}`}
                        value={candidate.id}
                        checked={isSelected}
                        onChange={() => handleSelect(title.id, candidate.id)}
                        className="sr-only"
                      />

                      <div className="relative">
                        <CandidatePhoto
                          src={candidate.photoUrl}
                          alt={`${candidate.name} (${candidate.rollNo})`}
                        />
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute top-2.5 right-2.5 flex size-7 items-center justify-center rounded-full border shadow-sm transition-colors",
                            isSelected
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-white/70 bg-background/80 text-transparent backdrop-blur-sm group-hover:border-primary/60",
                          )}
                        >
                          <Check className="size-4" />
                        </span>
                      </div>

                      <div className="flex flex-col gap-0.5 p-3">
                        <span className="truncate text-sm font-semibold leading-snug">
                          {candidate.name}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          Roll No: {candidate.rollNo}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
      </div>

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
