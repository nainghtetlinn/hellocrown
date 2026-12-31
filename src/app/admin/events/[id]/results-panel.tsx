"use client";

import { cn } from "cn";
import { BarChart3, Crown, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bar, BarChart, LabelList, XAxis, YAxis } from "recharts";
import { CandidatePhoto } from "@/components/candidate-photo";
import { GenderBadge } from "@/components/gender-badge";
import { Button } from "@/components/ui/button";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
} from "@/components/ui/chart";
import { formatEventTime } from "@/lib/events/datetime";
import type { AdminEventResults, TitleTally } from "@/lib/events/results";
import type { EventStatus } from "@/lib/events/state-machine";
import { getEventResultsAction } from "./actions";

const POLL_INTERVAL_MS = 3000;
const ROW_HEIGHT = 48;
const CHART_VERTICAL_PADDING = 22;

type ChartDatum = {
  candidateId: string;
  name: string;
  rollNo: string;
  photoUrl: string;
  voteCount: number;
  sharePercent: number;
  rank: number;
  isTied: boolean;
  isLeading: boolean;
  fill: string;
};

const RESULTS_CHART_CONFIG = {
  voteCount: {
    label: "Votes",
  },
  leader: {
    label: "Leading",
    color: "var(--chart-4)",
  },
  other: {
    label: "Candidate",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig;

function CandidateAvatarTick({
  x = 0,
  y = 0,
  payload,
  byId,
}: {
  x?: number | string;
  y?: number | string;
  payload?: { value?: string };
  byId: Map<string, ChartDatum>;
}) {
  const candidate = payload?.value ? byId.get(payload.value) : undefined;
  if (!candidate) return null;

  const numX = Number(x);
  const numY = Number(y);
  const avatarSize = candidate.isLeading ? "size-10" : "size-8";

  return (
    <g transform={`translate(${numX},${numY})`}>
      <foreignObject
        x={-58}
        y={-26}
        width={54}
        height={52}
        className="overflow-visible"
      >
        <div className="flex size-full items-center justify-end pr-1">
          <div className={cn("relative shrink-0", avatarSize)}>
            <div className="size-full overflow-hidden rounded-lg border bg-muted [&_svg]:size-5">
              <CandidatePhoto
                src={candidate.photoUrl}
                alt={candidate.name}
                className="aspect-square size-full"
              />
            </div>
            {candidate.isLeading ? (
              <Crown
                aria-hidden="true"
                className="pointer-events-none absolute -top-2.5 -right-2 size-4 rotate-[20deg] fill-amber-400 text-amber-500 drop-shadow-sm"
              />
            ) : null}
          </div>
        </div>
      </foreignObject>
    </g>
  );
}

function CandidateBarTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: ChartDatum }>;
}) {
  const datum = payload?.[0]?.payload;
  if (!active || !datum) return null;

  return (
    <div className="grid min-w-44 gap-1 rounded-lg border border-border/50 bg-background px-3 py-2 text-xs shadow-xl">
      <span className="font-semibold text-foreground">{datum.name}</span>
      <p className="text-muted-foreground">Roll No: {datum.rollNo}</p>
      <p className="font-medium tabular-nums text-foreground">
        {datum.voteCount} {datum.voteCount === 1 ? "vote" : "votes"}{" "}
        <span className="font-normal text-muted-foreground">
          ({datum.sharePercent}%)
        </span>
      </p>
    </div>
  );
}

function TitleResultsChart({
  title,
  animateBars,
}: {
  title: TitleTally;
  animateBars: boolean;
}) {
  const visibleCandidates = title.candidates.filter(
    (candidate) => candidate.voteCount > 0,
  );

  if (visibleCandidates.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No votes yet for this Title.
      </p>
    );
  }

  const maxVoteCount = Math.max(
    ...visibleCandidates.map((candidate) => candidate.voteCount),
  );

  const data: ChartDatum[] = visibleCandidates.map((candidate) => {
    const isLeading = candidate.rank === 1 && candidate.voteCount > 0;
    const sharePercent =
      title.totalTitleChoices > 0
        ? Math.round((candidate.voteCount / title.totalTitleChoices) * 100)
        : 0;

    return {
      candidateId: candidate.candidateId,
      name: candidate.name,
      rollNo: candidate.rollNo,
      photoUrl: candidate.photoUrl,
      voteCount: candidate.voteCount,
      sharePercent,
      rank: candidate.rank,
      isTied: candidate.isTied,
      isLeading,
      fill: isLeading ? "var(--color-leader)" : "var(--color-other)",
    };
  });

  const byId = new Map(data.map((item) => [item.candidateId, item]));
  const chartHeight = Math.max(
    data.length * ROW_HEIGHT + CHART_VERTICAL_PADDING,
    70,
  );

  return (
    <>
      <ChartContainer
        config={RESULTS_CHART_CONFIG}
        className="aspect-auto w-full"
        style={{ height: chartHeight }}
        initialDimension={{ width: 320, height: chartHeight }}
      >
        <BarChart
          accessibilityLayer
          data={data}
          layout="vertical"
          margin={{ top: 14, right: 44, bottom: 8, left: 4 }}
        >
          <XAxis
            type="number"
            dataKey="voteCount"
            hide
            domain={[0, maxVoteCount]}
          />
          <YAxis
            type="category"
            dataKey="candidateId"
            axisLine={false}
            tickLine={false}
            width={60}
            tick={(tickProps) => (
              <CandidateAvatarTick
                x={tickProps.x}
                y={tickProps.y}
                payload={tickProps.payload}
                byId={byId}
              />
            )}
          />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={<CandidateBarTooltip />}
          />
          <Bar
            dataKey="voteCount"
            radius={6}
            barSize={36}
            isAnimationActive={animateBars}
          >
            <LabelList
              dataKey="voteCount"
              position="right"
              offset={8}
              className="fill-foreground text-xs font-semibold tabular-nums"
            />
          </Bar>
        </BarChart>
      </ChartContainer>

      <ul className="sr-only" aria-label={`${title.name} vote tally`}>
        {data.map((candidate) => (
          <li
            key={candidate.candidateId}
            data-results-candidate-id={candidate.candidateId}
            data-results-candidate-name={candidate.name}
            data-rank={candidate.rank}
            data-vote-count={candidate.voteCount}
          >
            #{candidate.rank} {candidate.name} ({candidate.rollNo}):{" "}
            {candidate.voteCount} {candidate.voteCount === 1 ? "vote" : "votes"}{" "}
            ({candidate.sharePercent}%)
            {candidate.isTied ? " Tie" : ""}
          </li>
        ))}
      </ul>
    </>
  );
}

export function ResultsPanel({
  initialResults,
  initialFetchedAt,
  votingStatus,
  votingEndsAt,
}: {
  initialResults: AdminEventResults;
  initialFetchedAt: string;
  votingStatus: EventStatus;
  votingEndsAt: string | null;
}) {
  const router = useRouter();
  const [results, setResults] = useState<AdminEventResults>(initialResults);
  const [lastUpdated, setLastUpdated] = useState<string>(initialFetchedAt);
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const [hasPolled, setHasPolled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDeadlinePassed, setIsDeadlinePassed] = useState(false);

  const inFlightRef = useRef(false);
  const hasTriggeredCloseRefreshRef = useRef(false);

  useEffect(() => {
    setResults(initialResults);
    setLastUpdated(initialFetchedAt);
  }, [initialResults, initialFetchedAt]);

  useEffect(() => {
    if (votingStatus === "closed") {
      hasTriggeredCloseRefreshRef.current = false;
      setIsDeadlinePassed(false);
    } else if (votingEndsAt === null || Date.now() < Date.parse(votingEndsAt)) {
      hasTriggeredCloseRefreshRef.current = false;
      setIsDeadlinePassed(false);
    }
  }, [votingStatus, votingEndsAt]);

  const fetchResults = useCallback(
    async (mode: "manual" | "poll") => {
      if (mode === "poll" && inFlightRef.current) return;

      inFlightRef.current = true;
      if (mode === "manual") {
        setError(null);
        setIsManualRefreshing(true);
      }

      try {
        const response = await getEventResultsAction({
          eventId: results.eventId,
        });
        if (!response.ok) {
          setError(response.error);
          return;
        }
        setError(null);
        setResults(response.results);
        setLastUpdated(new Date().toISOString());
        if (mode === "poll") {
          setHasPolled(true);
        }
      } catch {
        setError("Network error while refreshing results. Please try again.");
      } finally {
        inFlightRef.current = false;
        if (mode === "manual") {
          setIsManualRefreshing(false);
        }
      }
    },
    [results.eventId],
  );

  const isLive = votingStatus === "open" && !isDeadlinePassed;

  useEffect(() => {
    if (!isLive) return;

    const endTimestamp = votingEndsAt ? Date.parse(votingEndsAt) : null;

    const checkDeadlineAndPoll = () => {
      if (endTimestamp !== null && Date.now() >= endTimestamp) {
        setIsDeadlinePassed(true);
        if (!hasTriggeredCloseRefreshRef.current) {
          hasTriggeredCloseRefreshRef.current = true;
          router.refresh();
        }
        return false;
      }

      if (document.visibilityState === "hidden") {
        return true;
      }

      void fetchResults("poll");
      return true;
    };

    const intervalId = window.setInterval(() => {
      if (!checkDeadlineAndPoll()) {
        window.clearInterval(intervalId);
      }
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkDeadlineAndPoll();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isLive, votingEndsAt, fetchResults, router]);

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
          <p
            className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground"
            suppressHydrationWarning
          >
            <span>Last updated {formattedUpdatedAt}</span>
            {isLive ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-primary">
                <span
                  aria-hidden="true"
                  className="size-1.5 animate-pulse rounded-full bg-primary"
                />
                Live · every 3s
              </span>
            ) : (
              <span>· Live counts tallied per Title.</span>
            )}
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
            disabled={isManualRefreshing}
            onClick={() => void fetchResults("manual")}
          >
            <RefreshCw
              data-icon="inline-start"
              className={cn(isManualRefreshing && "animate-spin")}
              aria-hidden="true"
            />
            {isManualRefreshing ? "Refreshing…" : "Refresh"}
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

                <TitleResultsChart title={title} animateBars={!hasPolled} />
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
