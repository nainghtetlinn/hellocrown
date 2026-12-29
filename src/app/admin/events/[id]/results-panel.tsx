"use client";

import { BarChart3, Lock, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CandidatePhoto } from "@/components/candidate-photo";
import { GenderBadge } from "@/components/gender-badge";
import { Button } from "@/components/ui/button";
import type { AdminEventResults } from "@/lib/events/results";
import { getEventResultsAction } from "./actions";

export function ResultsPanel({
  initialResults,
  initialFetchedAt,
}: {
  initialResults: AdminEventResults;
  initialFetchedAt: string;
}) {
  const router = useRouter();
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
      router.refresh();
    } catch {
      setError("Network error while refreshing results. Please try again.");
    } finally {
      setIsRefreshing(false);
    }
  }

  const formattedUpdatedAt = new Date(lastUpdated).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  return (
    <section
      aria-labelledby="private-results-heading"
      className="flex flex-col gap-6 rounded-2xl border bg-card p-6 text-card-foreground shadow-sm"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <BarChart3
              className="size-5 text-muted-foreground"
              aria-hidden="true"
            />
            <h2
              id="private-results-heading"
              className="text-lg font-semibold tracking-tight"
            >
              Private Results
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full border bg-muted/50 px-2 py-0.5 text-xs font-medium text-muted-foreground">
              <Lock className="size-3" aria-hidden="true" />
              Admin only
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Live vote counts tallied independently per Title. Public voters
            never see counts, rankings, or IP data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-xl border bg-muted/30 px-4 py-2 text-right">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Total Ballots
            </p>
            <p
              data-testid="total-ballots"
              className="text-xl font-semibold tabular-nums leading-tight"
            >
              {results.totalBallots}
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            disabled={isRefreshing}
            onClick={handleRefresh}
          >
            <RefreshCw
              className={isRefreshing ? "animate-spin" : ""}
              aria-hidden="true"
            />
            {isRefreshing ? "Refreshing…" : "Refresh results"}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span suppressHydrationWarning>Last updated {formattedUpdatedAt}</span>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>

      {results.titles.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-muted/20 p-8 text-center text-sm text-muted-foreground">
          No Titles configured yet. Add Titles and Candidates to track live vote
          counts here.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {results.titles.map((title) => {
            const maxVotes = title.candidates[0]?.voteCount ?? 0;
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
                      className="text-base font-semibold tracking-tight"
                    >
                      {title.name}
                    </h3>
                    <GenderBadge gender={title.gender} />
                  </div>
                  <span className="text-xs font-medium tabular-nums text-muted-foreground">
                    {title.totalVotes}{" "}
                    {title.totalVotes === 1 ? "vote" : "votes"}
                  </span>
                </div>

                {title.candidates.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    No eligible Candidates for this Title yet.
                  </p>
                ) : (
                  <ol className="flex flex-col gap-2.5">
                    {title.candidates.map((candidate) => {
                      const barPercent =
                        maxVotes > 0
                          ? Math.round((candidate.voteCount / maxVotes) * 100)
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
                          className="flex flex-col gap-2 rounded-lg border bg-card p-2.5"
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className={`inline-flex min-w-8 shrink-0 items-center justify-center rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
                                isLeading
                                  ? "bg-primary/15 text-primary"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              #{candidate.rank}
                            </span>

                            <div className="size-10 shrink-0 overflow-hidden rounded-lg border">
                              <CandidatePhoto
                                src={candidate.photoUrl}
                                alt={candidate.name}
                                className="aspect-square size-full"
                              />
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-sm font-medium">
                                  {candidate.name}
                                </span>
                                {candidate.isTied ? (
                                  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-200">
                                    Tie
                                  </span>
                                ) : null}
                              </div>
                              <p className="truncate text-xs text-muted-foreground">
                                Roll No: {candidate.rollNo}
                              </p>
                            </div>

                            <div className="shrink-0 text-right">
                              <p className="text-sm font-semibold tabular-nums">
                                {candidate.voteCount}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {candidate.voteCount === 1 ? "vote" : "votes"}
                              </p>
                            </div>
                          </div>

                          <div
                            aria-hidden="true"
                            className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                          >
                            <div
                              className={`h-full rounded-full transition-all duration-200 ${
                                isLeading ? "bg-primary" : "bg-primary/50"
                              }`}
                              style={{ width: `${barPercent}%` }}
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
