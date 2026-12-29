import { Crown } from "lucide-react";
import { connection } from "next/server";
import { Suspense } from "react";
import { EventStatusBadge } from "@/components/event-status-badge";
import { getDb } from "@/db";
import { getFeaturedEventSummary } from "@/lib/events/service";
import type { EventStatus } from "@/lib/events/state-machine";

const STATUS_DESCRIPTIONS: Record<EventStatus, string> = {
  draft: "This event is being prepared. Check back soon.",
  scheduled: "Voting is scheduled to open soon.",
  open: "Voting is open now.",
  closed: "Voting is closed.",
};

async function FeaturedEventContent() {
  await connection();
  const featured = await getFeaturedEventSummary({
    db: getDb(),
    now: new Date(),
  });

  if (!featured) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
        <div className="flex max-w-md flex-col items-center gap-4">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Crown className="size-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            HelloCrown
          </h1>
          <p className="text-base text-muted-foreground">
            No active voting event right now
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <div className="flex max-w-md flex-col items-center gap-4">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Crown className="size-6" aria-hidden="true" />
        </div>
        <EventStatusBadge status={featured.status} />
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {featured.name}
        </h1>
        <p className="text-base text-muted-foreground">
          {STATUS_DESCRIPTIONS[featured.status]}
        </p>
      </div>
    </main>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <main className="flex flex-1 items-center justify-center px-6 py-24">
          <p className="text-sm text-muted-foreground">Loading…</p>
        </main>
      }
    >
      <FeaturedEventContent />
    </Suspense>
  );
}
