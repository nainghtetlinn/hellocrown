"use client";

import { cn } from "cn";
import { BarChart3, Crown, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { CandidatePhoto } from "@/components/candidate-photo";
import { GenderBadge } from "@/components/gender-badge";
import { Button } from "@/components/ui/button";
import { formatEventTime } from "@/lib/events/datetime";
import type { AdminEventResults } from "@/lib/events/results";
import { getEventResultsAction } from "./actions";

export function ResultsPanel({
  initialResults,
  initialFetchedAt,
}: {
  initialResults: AdminEventResults;
  initialFetchedAt: string;
}) {
  const [results, setResults] = useState<AdminEventResults>(initialResults);
  const [lastUpdated, setLastUpdated] = useState<string>(initialFetchedAt);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setResults(initialResults);
    setLastUpdated(initialFetchedAt);
  }, [initialResults, initialFetchedAt]);

  async function handleRefresh() {
    setError(null);
    setIsRefreshing(true);
    try {
      const response = await getEventResultsAction({
        eventId: results.eventId,
      });
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setResults(response.results);
      setLastUpdated(new Date().toISOString());
    } catch {
      setError("Network error while refreshing results. Please try again.");
    } finally {
      setIsRefreshing(false);
    }
  }

  const formattedUpdatedAt = formatEventTime(lastUpdated);

  return (
    <section
      aria-labelledby="results-heading"
      className="flex flex-col gap-5 rounded-2xl border bg-card p-6 text-card-foreground shadow-sm"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <BarChart3 className="size-5 text-primary" aria-hidden="true" />
            <h2
              id="results-heading"
              className="text-lg font-semibold tracking-tight"
            >
              Results
            </h2>
          </div>
          <p className="text-xs text-muted-foreground" suppressHydrationWarning>
            Last updated {formattedUpdatedAt} · Live counts tallied per Title.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-baseline gap-2 rounded-xl border bg-background px-3.5 py-2">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Vote(s)
            </span>
            <span
              data-testid="total-votes"
              className="text-xl font-semibold tabular-nums leading-none"
            >
              {results.totalVotes}
            </span>
          </div>

          <Button
            type="button"
            variant="outline"
            aria-label="Refresh results"
            disabled={isRefreshing}
            onClick={handleRefresh}
          >
            <RefreshCw
              data-icon="inline-start"
              className={cn(isRefreshing && "animate-spin")}
              aria-hidden="true"
            />
            {isRefreshing ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {results.titles.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-muted/20 p-8 text-center text-sm text-muted-foreground">
          No Titles configured yet. Add Titles and Candidates to track live vote
          counts here.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {results.titles.map((title) => {
            const headingId = `results-title-${title.titleId}`;

            return (
              <section
                key={title.titleId}
                aria-labelledby={headingId}
                data-results-title-id={title.titleId}
                data-results-title-name={title.name}
                className="flex flex-col gap-3 rounded-xl border bg-background p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3
                      id={headingId}
                      className="text-sm font-semibold tracking-tight"
                    >
                      {title.name}
                    </h3>
                    <GenderBadge gender={title.gender} />
                  </div>
                  <span className="text-xs font-medium tabular-nums text-muted-foreground">
                    {title.totalTitleChoices} vote(s)
                  </span>
                </div>

                {title.candidates.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    No eligible Candidates for this Title yet.
                  </p>
                ) : (
                  <ol className="flex flex-col gap-2">
                    {title.candidates.map((candidate) => {
                      const sharePercent =
                        title.totalTitleChoices > 0
                          ? Math.round(
                              (candidate.voteCount / title.totalTitleChoices) *
                                100,
                            )
                          : 0;
                      const isLeading =
                        candidate.rank === 1 && candidate.voteCount > 0;

                      return (
                        <li
                          key={candidate.candidateId}
                          data-results-candidate-id={candidate.candidateId}
                          data-results-candidate-name={candidate.name}
                          data-rank={candidate.rank}
                          data-vote-count={candidate.voteCount}
                          className={cn(
                            "flex flex-col gap-2 rounded-lg border px-3 py-2.5 transition-colors",
                            isLeading
                              ? "border-primary/35 bg-primary/5"
                              : "bg-card",
                          )}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={cn(
                                "inline-flex min-w-8 shrink-0 items-center justify-center rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums",
                                isLeading
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-muted text-muted-foreground",
                              )}
                            >
                              #{candidate.rank}
                            </span>

                            <div className="relative size-9 shrink-0">
                              <div className="size-full overflow-hidden rounded-lg border">
                                <CandidatePhoto
                                  src={candidate.photoUrl}
                                  alt={candidate.name}
                                  className="aspect-square size-full"
                                />
                              </div>
                              {isLeading ? (
                                <Crown
                                  aria-hidden="true"
                                  className="pointer-events-none absolute -top-2.5 -right-2 size-4 rotate-[20deg] fill-amber-400 text-amber-500 drop-shadow-sm"
                                />
                              ) : null}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-sm font-medium">
                                  {candidate.name}
                                </span>
                                {candidate.isTied && candidate.voteCount > 0 ? (
                                  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-200">
                                    Tie
                                  </span>
                                ) : null}
                              </div>
                              <p className="truncate text-xs text-muted-foreground">
                                Roll No: {candidate.rollNo}
                              </p>
                            </div>

                            <div className="shrink-0 text-right tabular-nums">
                              <p className="text-sm font-semibold">
                                {candidate.voteCount}
                                <span className="ml-1 text-xs font-normal text-muted-foreground">
                                  {sharePercent}%
                                </span>
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {candidate.voteCount === 1 ? "vote" : "votes"}
                              </p>
                            </div>
                          </div>

                          <div
                            aria-hidden="true"
                            className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                          >
                            <div
                              className={cn(
                                "h-full rounded-full transition-all duration-300",
                                isLeading ? "bg-primary" : "bg-primary/45",
                              )}
                              style={{ width: `${sharePercent}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
