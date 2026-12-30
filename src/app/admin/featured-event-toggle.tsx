"use client";

import { Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { setFeaturedEventAction } from "./events/actions";

export function FeaturedEventToggle({
  eventId,
  eventName,
  isFeatured,
}: {
  eventId: string;
  eventName: string;
  isFeatured: boolean;
}) {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleToggle() {
    setError(null);
    setIsBusy(true);
    try {
      const result = await setFeaturedEventAction({
        eventId: isFeatured ? null : eventId,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={isFeatured}
        aria-label={
          isFeatured
            ? `Unfeature ${eventName}`
            : `Set ${eventName} as Featured Event`
        }
        title={
          isFeatured
            ? "Featured Event (click to clear)"
            : "Set as Featured Event"
        }
        disabled={isBusy}
        onClick={handleToggle}
        className={cn(
          "inline-flex size-8 cursor-pointer items-center justify-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-60",
          isFeatured
            ? "border-amber-400/50 bg-amber-400/15 text-amber-600 hover:bg-amber-400/25 dark:text-amber-400"
            : "border-border bg-background text-muted-foreground hover:border-amber-400/50 hover:text-amber-500 dark:hover:text-amber-400",
        )}
      >
        <Star
          className={cn("size-4 shrink-0", isFeatured && "fill-current")}
          aria-hidden="true"
        />
      </button>

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
