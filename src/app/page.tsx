import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  FeaturedEventView,
  type SerializedFeaturedEvent,
} from "@/components/featured-event-view";
import { getDb } from "@/db";
import { getFeaturedEventPublicView } from "@/lib/events/service";
import type { VotingStatus } from "@/lib/events/state-machine";
import { getVotedCookieName } from "@/lib/votes/cookie";

async function FeaturedEventContent() {
  await connection();
  const [featured, cookieStore] = await Promise.all([
    getFeaturedEventPublicView({
      db: getDb(),
      now: new Date(),
    }),
    cookies(),
  ]);

  const status: VotingStatus | null = featured
    ? featured.status === "open"
      ? "open"
      : "closed"
    : null;

  const serialized: SerializedFeaturedEvent | null =
    featured && status
      ? {
          id: featured.id,
          name: featured.name,
          endsAt: featured.endsAt ? featured.endsAt.toISOString() : null,
          status,
          serverNow: featured.serverNow.toISOString(),
          titles: status === "open" ? featured.titles : [],
        }
      : null;

  const hasVoted = featured
    ? cookieStore.has(getVotedCookieName(featured.id))
    : false;

  return <FeaturedEventView event={serialized} hasVoted={hasVoted} />;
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
