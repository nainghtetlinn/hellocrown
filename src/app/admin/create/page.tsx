import { ArrowLeft, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { isAdminSession } from "@/lib/auth/admin-guard";
import { getServerSession } from "@/lib/auth/session";
import { AdminHeader } from "../admin-header";
import { SignOutButton } from "../sign-out-button";
import { CreateEventForm } from "./create-event-form";

async function CreateEventContent() {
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

  return (
    <div className="flex flex-1 flex-col">
      <AdminHeader email={session.user.email} />

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-10">
        <div className="flex flex-col gap-3">
          <Link
            href="/admin"
            className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to Events
          </Link>

          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Create Event
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Fill out the details below. You will be taken straight to manage
              candidates and schedule after creating it.
            </p>
          </div>
        </div>

        <CreateEventForm />
      </main>
    </div>
  );
}

export default function AdminCreateEventPage() {
  return (
    <Suspense
      fallback={
        <main className="flex flex-1 items-center justify-center px-6 py-16">
          <p className="text-sm text-muted-foreground">Loading…</p>
        </main>
      }
    >
      <CreateEventContent />
    </Suspense>
  );
}
