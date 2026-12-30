import { Crown } from "lucide-react";
import Link from "next/link";
import { SignOutButton } from "./sign-out-button";

export function AdminHeader({ email }: { email: string }) {
  return (
    <header className="sticky top-0 z-20 border-b bg-background">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-6">
        <Link
          href="/admin"
          className="inline-flex items-center gap-2.5 font-semibold tracking-tight"
        >
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Crown className="size-4" aria-hidden="true" />
          </span>
          <span>HelloCrown Admin</span>
        </Link>
        <div className="flex items-center gap-4">
          <span className="hidden text-sm text-muted-foreground sm:inline">
            {email}
          </span>
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
