import { Crown } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { isAdminSession } from "@/lib/auth/admin-guard";
import { getServerSession } from "@/lib/auth/session";
import { LoginForm } from "./login-form";

async function AdminLoginContent() {
  const session = await getServerSession();
  if (isAdminSession(session)) {
    redirect("/admin");
  }

  return <LoginForm />;
}

export default function AdminLoginPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-sm rounded-2xl border bg-card p-6 text-card-foreground shadow-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Crown className="size-5" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">
            Admin Sign In
          </h1>
          <p className="text-sm text-muted-foreground">
            Sign in with your organizer account to manage HelloCrown.
          </p>
        </div>
        <Suspense
          fallback={<p className="text-sm text-muted-foreground">Loading…</p>}
        >
          <AdminLoginContent />
        </Suspense>
      </div>
    </main>
  );
}
