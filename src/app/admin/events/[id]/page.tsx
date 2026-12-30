import { ArrowLeft, Lock, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { EventStatusBadge } from "@/components/event-status-badge";
import { getDb } from "@/db";
import { isAdminSession } from "@/lib/auth/admin-guard";
import { getServerSession } from "@/lib/auth/session";
import { serializeCandidate } from "@/lib/candidates/serialize";
import { listCandidates } from "@/lib/candidates/service";
import { getEventResults } from "@/lib/events/results";
import { EventError, getEventById } from "@/lib/events/service";
import {
  resolveVotingStatus,
  type VotingStatus,
} from "@/lib/events/state-machine";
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
      <main className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <div className="flex max-w-md flex-col items-center gap-4 rounded-2xl border bg-card p-8 text-card-foreground shadow-sm">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <ShieldAlert className="size-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">
            Admin access required
          </h1>
          <p className="text-sm text-muted-foreground">
            Signed in as {session.user.email}, which does not have administrator
            permissions.
          </p>
          <SignOutButton />
        </div>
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
  const fetchedAt = new Date();
  const fetchedAtIso = fetchedAt.toISOString();
  const votingStatus: VotingStatus = resolveVotingStatus(
    { isOpen: event.isOpen, endsAt: event.endsAt },
    fetchedAt,
  );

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

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
        <div className="flex flex-col gap-4">
          <Link
            href="/admin"
            className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to Events
          </Link>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
              <h1 className="truncate text-2xl font-semibold tracking-tight">
                {event.name}
              </h1>
              <EventStatusBadge status={votingStatus} />
            </div>

            <EventActions
              eventId={event.id}
              eventName={event.name}
              isFeatured={event.isFeatured}
            />
          </div>
        </div>

        {event.isRosterLocked ? (
          <output className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-medium">
                Voting is currently open. Close voting to edit Candidates and
                Titles.
              </p>
              <p className="mt-0.5 text-amber-800/90 dark:text-amber-200/90">
                Candidates and Titles are locked while voting is open. Close
                voting below to make changes, then start voting again when
                ready.
              </p>
            </div>
          </output>
        ) : null}

        <VotingControl
          event={{
            id: event.id,
            endsAt: event.endsAt ? event.endsAt.toISOString() : null,
            status: votingStatus,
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
