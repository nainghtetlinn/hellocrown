import { ArrowLeft, Crown, Lock, ShieldAlert, Star } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import {
  EventManualOverrideBadge,
  EventStatusBadge,
} from "@/components/event-status-badge";
import { getDb } from "@/db";
import { isAdminSession } from "@/lib/auth/admin-guard";
import { getServerSession } from "@/lib/auth/session";
import { serializeCandidate } from "@/lib/candidates/serialize";
import { listCandidates } from "@/lib/candidates/service";
import { getEventResults } from "@/lib/events/results";
import { EventError, getEventById } from "@/lib/events/service";
import { listTitles } from "@/lib/titles/service";
import { SignOutButton } from "../../sign-out-button";
import { CandidatesManager } from "./candidates-manager";
import { ResultsPanel } from "./results-panel";
import { ScheduleControl } from "./schedule-control";
import { TitlesManager } from "./titles-manager";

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
  const fetchedAtIso = new Date().toISOString();

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Crown className="size-4" aria-hidden="true" />
            </div>
            <Link href="/admin" className="font-semibold tracking-tight">
              HelloCrown Admin
            </Link>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden text-sm text-muted-foreground sm:inline">
              {session.user.email}
            </span>
            <SignOutButton />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
        <div className="flex flex-col gap-3">
          <Link
            href="/admin"
            className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to Events
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">
              {event.name}
            </h1>
            <EventStatusBadge status={event.status} />
            <EventManualOverrideBadge
              manualState={event.manualState}
              status={event.status}
            />
            {event.isFeatured ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                <Star className="size-3 fill-current" aria-hidden="true" />
                Featured Event
              </span>
            ) : null}
          </div>
        </div>

        {event.isRosterLocked ? (
          <output className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-medium">
                Candidates and Titles are permanently locked
              </p>
              <p className="mt-0.5 text-amber-800/90 dark:text-amber-200/90">
                Voting has already opened (or started) for this event, so
                Candidates and Titles can no longer be added, edited, reordered,
                or deleted — even if voting is currently toggled off.
              </p>
            </div>
          </output>
        ) : null}

        <ScheduleControl
          event={{
            id: event.id,
            startsAt: event.startsAt ? event.startsAt.toISOString() : null,
            endsAt: event.endsAt ? event.endsAt.toISOString() : null,
            manualState: event.manualState,
            status: event.status,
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
        />

        <CandidatesManager
          eventId={event.id}
          initialCandidates={serializedCandidates}
          isRosterLocked={event.isRosterLocked}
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
