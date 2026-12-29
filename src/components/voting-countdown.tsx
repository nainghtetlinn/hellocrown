"use client";

import { Clock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  computeClockOffsetMs,
  formatCountdown,
  formatEventDateTime,
  getRemainingMs,
} from "@/lib/events/datetime";

export function VotingCountdown({
  label,
  targetIso,
  serverNowIso,
}: {
  label: string;
  targetIso: string;
  serverNowIso: string;
}) {
  const router = useRouter();
  const hasRefreshedRef = useRef(false);

  // Initial remaining time uses serverNowIso so SSR and first client paint match.
  const [remainingMs, setRemainingMs] = useState(() =>
    getRemainingMs(targetIso, Date.parse(serverNowIso), 0),
  );

  useEffect(() => {
    hasRefreshedRef.current = false;
    const clockOffsetMs = computeClockOffsetMs(serverNowIso, Date.now());
    const initialRemaining = getRemainingMs(
      targetIso,
      Date.now(),
      clockOffsetMs,
    );
    const shouldRefreshOnZero = initialRemaining > 0;
    setRemainingMs(initialRemaining);

    if (initialRemaining <= 0) {
      return;
    }

    const timer = window.setInterval(() => {
      const next = getRemainingMs(targetIso, Date.now(), clockOffsetMs);
      setRemainingMs(next);
      if (next <= 0) {
        window.clearInterval(timer);
        if (shouldRefreshOnZero && !hasRefreshedRef.current) {
          hasRefreshedRef.current = true;
          router.refresh();
        }
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [router, serverNowIso, targetIso]);

  return (
    <div
      role="timer"
      aria-live="off"
      className="flex flex-col items-center gap-1.5 rounded-2xl border bg-card px-5 py-4 text-center text-card-foreground shadow-sm"
    >
      <div className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
        <Clock className="size-3.5" aria-hidden="true" />
        <span>{label}</span>
      </div>
      <p className="font-semibold text-2xl tabular-nums tracking-tight sm:text-3xl">
        {formatCountdown(remainingMs)}
      </p>
      <p className="text-xs text-muted-foreground" suppressHydrationWarning>
        {formatEventDateTime(targetIso)}
      </p>
    </div>
  );
}
