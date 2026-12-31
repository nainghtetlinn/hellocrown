import { ArrowLeft, Lock, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { EventStatusBadge } from "@/components/event-status-badge";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getDb } from "@/db";
import { isAdminSession } from "@/lib/auth/admin-guard";
import { getServerSession } from "@/lib/auth/session";
import { serializeCandidate } from "@/lib/candidates/serialize";
import { listCandidates } from "@/lib/candidates/service";
import { getEventResults } from "@/lib/events/results";
import { EventError, getEventById } from "@/lib/events/service";
import { listTitles } from "@/lib/titles/service";
import { AdminHeader } from "../../admin-header";
import { SignOutButton } from "../../sign-out-button";
import { CandidatesManager } from "./candidates-manager";
import { EventActions } from "./event-actions";
import { ResultsPanel } from "./results-panel";
import { TitlesManager } from "./titles-manager";
import { VotingControl } from "./voting-control";

async function EventDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerSession();
  if (!session?.user) {
    redirect("/admin/login");
  }

  if (!isAdminSession(session)) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-12 text-center sm:px-6 sm:py-16">
        <Card className="w-full max-w-md shadow-sm">
          <CardContent className="flex flex-col items-center gap-4">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
              <ShieldAlert className="size-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight">
              Admin access required
            </h1>
            <p className="text-sm text-muted-foreground">
              {session.user.email} does not have admin access.
            </p>
            <SignOutButton />
          </CardContent>
        </Card>
      </main>
    );
  }

  const { id } = await params;
  const db = getDb();
  let event: Awaited<ReturnType<typeof getEventById>>;
  try {
    event = await getEventById({ db, session }, { id });
  } catch (error) {
    if (error instanceof EventError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  const [eventTitles, eventCandidates, eventResults] = await Promise.all([
    listTitles({ db, session }, { eventId: event.id }),
    listCandidates({ db, session }, { eventId: event.id }),
    getEventResults({ db, session }, { eventId: event.id }),
  ]);

  const serializedCandidates = eventCandidates.map(serializeCandidate);
  const fetchedAtIso = new Date().toISOString();

  const titleChoiceCountsByTitle: Record<string, number> = {};
  const titleChoiceCountsByCandidate: Record<string, number> = {};
  for (const title of eventResults.titles) {
    titleChoiceCountsByTitle[title.titleId] = title.totalTitleChoices;
    for (const candidate of title.candidates) {
      if (candidate.voteCount > 0) {
        titleChoiceCountsByCandidate[candidate.candidateId] =
          (titleChoiceCountsByCandidate[candidate.candidateId] ?? 0) +
          candidate.voteCount;
      }
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <AdminHeader email={session.user.email} />

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-3 py-5 sm:gap-6 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-4">
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            className="w-fit -ml-2 text-muted-foreground hover:text-foreground"
            render={<Link href="/admin" />}
          >
            <ArrowLeft data-icon="inline-start" aria-hidden="true" />
            Back to Events
          </Button>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
              <h1 className="truncate text-2xl font-semibold tracking-tight">
                {event.name}
              </h1>
              <EventStatusBadge status={event.status} />
            </div>

            <EventActions
              eventId={event.id}
              eventName={event.name}
              isFeatured={event.isFeatured}
            />
          </div>
        </div>

        {event.isRosterLocked ? (
          <Alert className="rounded-2xl border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200">
            <Lock aria-hidden="true" />
            <AlertTitle>
              Voting is currently open. Close voting to edit Candidates and
              Titles.
            </AlertTitle>
          </Alert>
        ) : null}

        <VotingControl
          event={{
            id: event.id,
            endsAt: event.endsAt ? event.endsAt.toISOString() : null,
            status: event.status,
            serverNow: fetchedAtIso,
          }}
        />

        <ResultsPanel
          initialResults={eventResults}
          initialFetchedAt={fetchedAtIso}
        />

        <TitlesManager
          eventId={event.id}
          initialTitles={eventTitles}
          isRosterLocked={event.isRosterLocked}
          titleChoiceCounts={titleChoiceCountsByTitle}
        />

        <CandidatesManager
          eventId={event.id}
          initialCandidates={serializedCandidates}
          isRosterLocked={event.isRosterLocked}
          titleChoiceCounts={titleChoiceCountsByCandidate}
        />
      </main>
    </div>
  );
}

export default function AdminEventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="flex flex-1 items-center justify-center px-6 py-16">
          <p className="text-sm text-muted-foreground">Loading…</p>
        </main>
      }
    >
      <EventDetailContent params={params} />
    </Suspense>
  );
}
