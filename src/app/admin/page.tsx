import {
  ArrowRight,
  CalendarClock,
  Plus,
  ShieldAlert,
  Star,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EventStatusBadge } from "@/components/event-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { getDb } from "@/db";
import { isAdminSession } from "@/lib/auth/admin-guard";
import { getServerSession } from "@/lib/auth/session";
import { getVotingTimingLabel } from "@/lib/events/datetime";
import { type AdminEventSummary, listEvents } from "@/lib/events/service";
import { resolveVotingStatus } from "@/lib/events/state-machine";
import { cn } from "@/lib/utils";
import { AdminHeader } from "./admin-header";
import { FeaturedEventToggle } from "./featured-event-toggle";
import { SignOutButton } from "./sign-out-button";

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}

function EventCard({
  event,
  serverNow,
}: {
  event: AdminEventSummary;
  serverNow: Date;
}) {
  const windowInput = { isOpen: event.isOpen, endsAt: event.endsAt };
  const votingStatus = resolveVotingStatus(windowInput, serverNow);
  const timingLabel = getVotingTimingLabel(windowInput, serverNow);

  return (
    <article
      className={cn(
        "flex flex-col gap-3 rounded-2xl border bg-card p-5 text-card-foreground shadow-sm transition-colors",
        event.isFeatured
          ? "border-amber-400/50 bg-amber-400/[0.04]"
          : "hover:border-primary/30 hover:bg-muted/30",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <EventStatusBadge status={votingStatus} />
        <FeaturedEventToggle
          eventId={event.id}
          eventName={event.name}
          isFeatured={event.isFeatured}
        />
      </div>

      <h2 className="text-base font-semibold tracking-tight">{event.name}</h2>

      {timingLabel ? (
        <span
          className="inline-flex items-center gap-1 text-xs text-muted-foreground"
          suppressHydrationWarning
        >
          <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{timingLabel}</span>
        </span>
      ) : null}

      <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs tabular-nums text-muted-foreground">
        <span>
          <strong className="font-semibold text-foreground">
            {event.candidateCount}
          </strong>{" "}
          {plural(event.candidateCount, "candidate", "candidates")}
        </span>
        <span>
          <strong className="font-semibold text-foreground">
            {event.titleCount}
          </strong>{" "}
          {plural(event.titleCount, "title", "titles")}
        </span>
        <span>
          <strong className="font-semibold text-foreground">
            {event.voteCount}
          </strong>{" "}
          {plural(event.voteCount, "vote", "votes")}
        </span>
      </div>

      <div className="mt-auto pt-1">
        <Link
          href={`/admin/events/${event.id}`}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          Manage Event
          <ArrowRight aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

function FeaturedSpotlightCard({
  event,
  serverNow,
}: {
  event: AdminEventSummary;
  serverNow: Date;
}) {
  const windowInput = { isOpen: event.isOpen, endsAt: event.endsAt };
  const votingStatus = resolveVotingStatus(windowInput, serverNow);
  const timingLabel = getVotingTimingLabel(windowInput, serverNow);

  return (
    <article className="grid gap-6 rounded-[22px] border border-primary/30 bg-gradient-to-br from-primary/10 via-card to-card p-6 text-card-foreground shadow-sm sm:p-7 md:grid-cols-[1.3fr_auto] md:items-center">
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
            <Star className="size-3 fill-current" aria-hidden="true" />
            Featured Event
          </span>
          <EventStatusBadge status={votingStatus} />
        </div>

        <h2 className="text-2xl font-semibold tracking-tight">{event.name}</h2>

        {timingLabel ? (
          <span
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
            suppressHydrationWarning
          >
            <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{timingLabel}</span>
          </span>
        ) : null}
      </div>

      <div className="flex flex-col gap-4 md:items-end">
        <div className="flex gap-6 tabular-nums">
          <div className="flex flex-col md:items-end">
            <strong className="text-2xl font-semibold leading-tight tracking-tight">
              {event.candidateCount}
            </strong>
            <span className="text-xs text-muted-foreground">
              {plural(event.candidateCount, "candidate", "candidates")}
            </span>
          </div>
          <div className="flex flex-col md:items-end">
            <strong className="text-2xl font-semibold leading-tight tracking-tight">
              {event.titleCount}
            </strong>
            <span className="text-xs text-muted-foreground">
              {plural(event.titleCount, "title", "titles")}
            </span>
          </div>
          <div className="flex flex-col md:items-end">
            <strong className="text-2xl font-semibold leading-tight tracking-tight">
              {event.voteCount}
            </strong>
            <span className="text-xs text-muted-foreground">
              {plural(event.voteCount, "vote", "votes")}
            </span>
          </div>
        </div>

        <Link
          href={`/admin/events/${event.id}`}
          className={cn(buttonVariants({ size: "lg" }))}
        >
          Manage Event
          <ArrowRight aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

async function AdminDashboardContent() {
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

  const serverNow = new Date();
  const events = await listEvents({ db: getDb(), session, now: serverNow });
  const featuredEvent = events.find((event) => event.isFeatured) ?? null;

  return (
    <div className="flex flex-1 flex-col">
      <AdminHeader email={session.user.email} />

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-7 px-6 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Events</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage fresher welcome events and select one to manage its voting,
              candidates, titles, and results.
            </p>
          </div>

          <Link href="/admin/create" className={buttonVariants()}>
            <Plus aria-hidden="true" />
            Create Event
          </Link>
        </div>

        {events.length === 0 ? (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed bg-card px-6 py-14 text-center">
            <p className="text-sm text-muted-foreground">
              No events yet. Create your first fresher welcome event to get
              started.
            </p>
            <Link href="/admin/create" className={buttonVariants()}>
              <Plus aria-hidden="true" />
              Create Event
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-7">
            {featuredEvent ? (
              <FeaturedSpotlightCard
                event={featuredEvent}
                serverNow={serverNow}
              />
            ) : null}

            <section className="flex flex-col gap-3">
              {featuredEvent ? (
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  All Events
                </h2>
              ) : null}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {events.map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    serverNow={serverNow}
                  />
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <main className="flex flex-1 items-center justify-center px-6 py-16">
          <p className="text-sm text-muted-foreground">Loading…</p>
        </main>
      }
    >
      <AdminDashboardContent />
    </Suspense>
  );
}
