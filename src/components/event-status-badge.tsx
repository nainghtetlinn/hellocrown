import { cn } from "cn";
import type { EventStatus } from "@/lib/events/state-machine";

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
