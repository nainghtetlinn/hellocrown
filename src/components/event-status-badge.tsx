import { cn } from "cn";
import type { EventManualState, EventStatus } from "@/lib/events/state-machine";

const STATUS_CONFIG: Record<EventStatus, { label: string; className: string }> =
  {
    draft: {
      label: "Draft",
      className: "border-border bg-muted text-muted-foreground",
    },
    scheduled: {
      label: "Scheduled",
      className:
        "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
    },
    open: {
      label: "Open",
      className:
        "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
    },
    closed: {
      label: "Closed",
      className:
        "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-300",
    },
  };

export function EventStatusBadge({
  status,
  className,
}: {
  status: EventStatus;
  className?: string;
}) {
  const config = STATUS_CONFIG[status];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        config.className,
        className,
      )}
    >
      {config.label}
    </span>
  );
}

export function EventManualOverrideBadge({
  manualState,
  status,
  showScheduleLabel = false,
  className,
}: {
  manualState: EventManualState;
  status: EventStatus;
  showScheduleLabel?: boolean;
  className?: string;
}) {
  let config: { label: string; className: string } | null = null;

  if (manualState === null) {
    if (showScheduleLabel) {
      config = {
        label: "Following schedule",
        className: "border-border bg-background text-muted-foreground",
      };
    }
  } else if (manualState === "open") {
    const expiredByEndTime = status === "closed";
    config = expiredByEndTime
      ? {
          label: "Manual override: ON (end time passed)",
          className:
            "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
        }
      : {
          label: "Manual override: ON",
          className:
            "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300",
        };
  } else {
    config = {
      label: "Manual override: OFF",
      className:
        "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
    };
  }

  if (!config) return null;

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        config.className,
        className,
      )}
    >
      {config.label}
    </span>
  );
}
