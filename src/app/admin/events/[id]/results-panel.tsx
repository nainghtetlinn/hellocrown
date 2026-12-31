"use client";

import { cn } from "cn";
import { AlertCircle, BarChart3, Crown, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Bar, BarChart, LabelList, XAxis, YAxis } from "recharts";
import { CandidatePhoto } from "@/components/candidate-photo";
import { GenderBadge } from "@/components/gender-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
} from "@/components/ui/chart";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { formatEventTime } from "@/lib/events/datetime";
import type { AdminEventResults, TitleTally } from "@/lib/events/results";
import { getEventResultsAction } from "./actions";

const ROW_HEIGHT = 48;
const CHART_VERTICAL_PADDING = 18;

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
        x={-54}
        y={-26}
        width={52}
        height={52}
        className="overflow-visible"
      >
        <div className="flex size-full items-center justify-end pr-1.5">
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
    <Card
      size="sm"
      className="min-w-40 gap-1 rounded-lg bg-popover py-2 text-xs text-popover-foreground shadow-xl [--card-spacing:--spacing(2.5)]"
    >
      <CardContent className="flex flex-col gap-0.5">
        <span className="font-semibold text-foreground">{datum.name}</span>
        <p className="text-muted-foreground">Roll No: {datum.rollNo}</p>
        <p className="font-medium tabular-nums text-foreground">
          {datum.voteCount} {datum.voteCount === 1 ? "vote" : "votes"}{" "}
          <span className="font-normal text-muted-foreground">
            ({datum.sharePercent}%)
          </span>
        </p>
      </CardContent>
    </Card>
  );
}

function TitleResultsChart({ title }: { title: TitleTally }) {
  const visibleCandidates = title.candidates.filter(
    (candidate) => candidate.voteCount > 0,
  );

  if (visibleCandidates.length === 0) {
    return (
      <Empty className="p-4 sm:p-6">
        <EmptyHeader>
          <EmptyDescription>No votes yet.</EmptyDescription>
        </EmptyHeader>
      </Empty>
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
    66,
  );

  return (
    <>
      <ChartContainer
        config={RESULTS_CHART_CONFIG}
        className="aspect-auto w-full"
        style={{ height: chartHeight }}
        initialDimension={{ width: 280, height: chartHeight }}
      >
        <BarChart
          accessibilityLayer
          data={data}
          layout="vertical"
          margin={{ top: 12, right: 30, bottom: 6, left: 0 }}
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
            width={54}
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
          <Bar dataKey="voteCount" radius={6} barSize={36}>
            <LabelList
              dataKey="voteCount"
              position="right"
              offset={6}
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
      setError("Refresh failed. Try again.");
    } finally {
      setIsRefreshing(false);
    }
  }

  const formattedUpdatedAt = formatEventTime(lastUpdated);

  return (
    <section aria-labelledby="results-heading">
      <Card className="shadow-sm [--card-spacing:--spacing(3.5)] sm:[--card-spacing:--spacing(6)]">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <BarChart3 className="size-5 text-primary" aria-hidden="true" />
              <CardTitle
                id="results-heading"
                className="text-lg font-semibold tracking-tight"
              >
                Results
              </CardTitle>
            </div>
            <CardDescription className="text-xs" suppressHydrationWarning>
              Updated {formattedUpdatedAt}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className="h-8 gap-2 rounded-xl bg-background px-3"
            >
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Vote(s)
              </span>
              <span
                data-testid="total-votes"
                className="text-base font-semibold tabular-nums leading-none"
              >
                {results.totalVotes}
              </span>
            </Badge>

            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Refresh results"
              disabled={isRefreshing}
              onClick={() => void handleRefresh()}
            >
              <RefreshCw
                className={cn(isRefreshing && "animate-spin")}
                aria-hidden="true"
              />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-3 sm:gap-4">
          {error ? (
            <Alert variant="destructive">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {results.titles.length === 0 ? (
            <Empty className="border bg-muted/20 p-6 sm:p-8">
              <EmptyHeader>
                <EmptyDescription>No Titles yet.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="grid gap-5 sm:gap-6 md:grid-cols-2">
              {results.titles.map((title) => {
                const headingId = `results-title-${title.titleId}`;

                return (
                  <section
                    key={title.titleId}
                    aria-labelledby={headingId}
                    data-results-title-id={title.titleId}
                    data-results-title-name={title.name}
                    className="flex flex-col gap-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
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

                    <Separator />

                    <TitleResultsChart title={title} />
                  </section>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
