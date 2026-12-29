import { Crown, ShieldAlert } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { isAdminSession } from "@/lib/auth/admin-guard";
import { getServerSession } from "@/lib/auth/session";
import { listEvents } from "@/lib/events/service";
import { EventsManager, type SerializedAdminEvent } from "./events-manager";
import { SignOutButton } from "./sign-out-button";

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

  const events = await listEvents({ db: getDb(), session });
  const serializedEvents: SerializedAdminEvent[] = events.map((event) => ({
    ...event,
    startsAt: event.startsAt ? event.startsAt.toISOString() : null,
    endsAt: event.endsAt ? event.endsAt.toISOString() : null,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  }));

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Crown className="size-4" aria-hidden="true" />
            </div>
            <span className="font-semibold tracking-tight">
              HelloCrown Admin
            </span>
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
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Admin Console
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create fresher welcome events, choose the Featured Event shown on
            the homepage, and manage their lifecycle.
          </p>
        </div>

        <EventsManager initialEvents={serializedEvents} />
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
