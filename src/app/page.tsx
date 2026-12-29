import { connection } from "next/server";
import { Suspense } from "react";
import {
  FeaturedEventView,
  type SerializedFeaturedEvent,
} from "@/components/featured-event-view";
import { getDb } from "@/db";
import { getFeaturedEventPublicView } from "@/lib/events/service";

async function FeaturedEventContent() {
  await connection();
  const featured = await getFeaturedEventPublicView({
    db: getDb(),
    now: new Date(),
  });

  const serialized: SerializedFeaturedEvent | null = featured
    ? {
        id: featured.id,
        name: featured.name,
        startsAt: featured.startsAt ? featured.startsAt.toISOString() : null,
        endsAt: featured.endsAt ? featured.endsAt.toISOString() : null,
        status: featured.status,
        serverNow: featured.serverNow.toISOString(),
        titles:
          featured.status === "scheduled" || featured.status === "open"
            ? featured.titles.map((title) => ({
                id: title.id,
                name: title.name,
                gender: title.gender,
                sortOrder: title.sortOrder,
                candidates: title.candidates.map((candidate) => ({
                  id: candidate.id,
                  name: candidate.name,
                  rollNo: candidate.rollNo,
                  photoUrl: candidate.photoUrl,
                })),
              }))
            : [],
      }
    : null;

  return <FeaturedEventView event={serialized} />;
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
