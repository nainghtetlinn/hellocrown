import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import type { EventStatus } from "@/lib/events/state-machine";

const STATUS_CONFIG: Record<EventStatus, { label: string; className: string }> =
  {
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
    <Badge variant="outline" className={cn(config.className, className)}>
      {config.label}
    </Badge>
  );
}
