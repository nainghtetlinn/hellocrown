"use client";

import { CalendarClock, Play, PowerOff, Save, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import {
  EventManualOverrideBadge,
  EventStatusBadge,
} from "@/components/event-status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EventManualState, EventStatus } from "@/lib/events/state-machine";
import { toggleEventVotingAction, updateEventScheduleAction } from "../actions";

export type SerializedScheduleEvent = {
  id: string;
  startsAt: string | null;
  endsAt: string | null;
  manualState: EventManualState;
  hasOpenedVoting: boolean;
  status: EventStatus;
  isRosterLocked: boolean;
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isoToLocalDateTimeInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function localDateTimeInputToIso(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

function describeEffectiveWindow(event: SerializedScheduleEvent): string {
  if (event.manualState === "closed") {
    return "Manual override OFF keeps voting closed until you turn voting ON again, even if a schedule window is active or updated.";
  }
  if (event.manualState === "open") {
    if (event.status === "closed" && event.endsAt) {
      return `Voting closed automatically when the end time (${formatDateTime(event.endsAt)}) passed. Turn voting ON to clear it and reopen immediately, or set a future end time.`;
    }
    if (event.endsAt) {
      return `Voting is manually turned ON and will automatically close at ${formatDateTime(event.endsAt)}.`;
    }
    return "Voting is manually turned ON and will stay open until you turn it OFF or set a future end time.";
  }
  if (event.status === "scheduled" && event.startsAt) {
    return event.endsAt
      ? `Voting opens automatically at ${formatDateTime(event.startsAt)} and closes at ${formatDateTime(event.endsAt)}.`
      : `Voting opens automatically at ${formatDateTime(event.startsAt)}.`;
  }
  if (event.status === "open") {
    return event.endsAt
      ? `Voting is open on schedule and will automatically close at ${formatDateTime(event.endsAt)}.`
      : "Voting is open on schedule with no end time set.";
  }
  if (event.status === "closed" && event.endsAt) {
    return `The scheduled voting window ended at ${formatDateTime(event.endsAt)}.`;
  }
  return "No start time is configured yet. Set a schedule below or turn voting ON manually.";
}

export function ScheduleControl({ event }: { event: SerializedScheduleEvent }) {
  const router = useRouter();

  const [startsInput, setStartsInput] = useState("");
  const [endsInput, setEndsInput] = useState("");
  const [syncedStartsLocal, setSyncedStartsLocal] = useState("");
  const [syncedEndsLocal, setSyncedEndsLocal] = useState("");
  const [isEndsAtPast, setIsEndsAtPast] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);
  const [pendingToggle, setPendingToggle] = useState<"open" | "closed" | null>(
    null,
  );

  useEffect(() => {
    const nextStarts = isoToLocalDateTimeInput(event.startsAt);
    const nextEnds = isoToLocalDateTimeInput(event.endsAt);
    setStartsInput(nextStarts);
    setEndsInput(nextEnds);
    setSyncedStartsLocal(nextStarts);
    setSyncedEndsLocal(nextEnds);
    setIsEndsAtPast(
      event.endsAt !== null && new Date(event.endsAt).getTime() <= Date.now(),
    );
  }, [event.startsAt, event.endsAt]);

  const isBusy = isSavingSchedule || pendingToggle !== null;
  const hasUnsavedChanges =
    startsInput !== syncedStartsLocal || endsInput !== syncedEndsLocal;
  const willClearExpiredEnd =
    event.status !== "open" && event.endsAt !== null && isEndsAtPast;

  async function handleToggle(targetState: "open" | "closed") {
    setError(null);
    setNotice(null);
    setPendingToggle(targetState);

    const hadEndsAt = event.endsAt !== null;
    try {
      const result = await toggleEventVotingAction({
        id: event.id,
        manualState: targetState,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      if (targetState === "open") {
        if (hadEndsAt && result.endsAt === null) {
          setNotice(
            "Voting is now ON. The expired end time was cleared so voting stays open immediately.",
          );
        } else {
          setNotice("Voting is now ON.");
        }
      } else {
        setNotice(
          "Voting is now OFF. It will stay closed until you turn voting ON again.",
        );
      }
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setPendingToggle(null);
    }
  }

  async function handleSaveSchedule(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const startsIso =
      startsInput === syncedStartsLocal
        ? event.startsAt
        : localDateTimeInputToIso(startsInput);
    const endsIso =
      endsInput === syncedEndsLocal
        ? event.endsAt
        : localDateTimeInputToIso(endsInput);

    if (startsInput.trim() && !startsIso) {
      setError("Start time must be a valid date.");
      return;
    }
    if (endsInput.trim() && !endsIso) {
      setError("End time must be a valid date.");
      return;
    }
    if (startsIso && endsIso && new Date(endsIso) <= new Date(startsIso)) {
      setError("End time must be after start time.");
      return;
    }

    setIsSavingSchedule(true);
    try {
      const result = await updateEventScheduleAction({
        id: event.id,
        startsAt: startsIso,
        endsAt: endsIso,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      if (event.manualState === "closed") {
        setNotice(
          "Schedule saved. Voting remains closed because manual override is OFF until you turn voting ON again.",
        );
      } else if (event.manualState === "open" && result.endsAt) {
        setNotice(
          result.status === "closed"
            ? "Schedule saved. The updated end time is in the past, so voting is now closed."
            : "Schedule saved. Automatic closing is armed for the updated end time.",
        );
      } else {
        setNotice("Schedule saved.");
      }
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setIsSavingSchedule(false);
    }
  }

  return (
    <section className="flex flex-col gap-6 rounded-2xl border bg-card p-6 text-card-foreground shadow-sm">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <CalendarClock
            className="size-5 text-muted-foreground"
            aria-hidden="true"
          />
          <h2 className="text-lg font-semibold tracking-tight">
            Schedule &amp; Voting Control
          </h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Configure an automatic voting window or immediately override voting ON
          or OFF.
        </p>
      </div>

      <div className="flex flex-col gap-4 rounded-xl border bg-muted/30 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Effective status:
            </span>
            <EventStatusBadge status={event.status} />
            <EventManualOverrideBadge
              manualState={event.manualState}
              status={event.status}
              showScheduleLabel
            />
          </div>
          <p className="text-sm text-muted-foreground" suppressHydrationWarning>
            {describeEffectiveWindow(event)}
          </p>
          {willClearExpiredEnd ? (
            <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
              Turning voting ON will clear the expired end time so voting stays
              open immediately.
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            disabled={isBusy || event.status === "open"}
            onClick={() => handleToggle("open")}
          >
            <Play aria-hidden="true" />
            {pendingToggle === "open" ? "Opening…" : "Turn voting ON"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isBusy || event.manualState === "closed"}
            onClick={() => handleToggle("closed")}
          >
            <PowerOff aria-hidden="true" />
            {pendingToggle === "closed" ? "Closing…" : "Turn voting OFF"}
          </Button>
        </div>
      </div>

      <form onSubmit={handleSaveSchedule} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="schedule-starts-at"
                className="text-sm font-medium"
              >
                Start time <span className="text-muted-foreground">(opt.)</span>
              </label>
              {startsInput ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setStartsInput("")}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
                >
                  <X className="size-3" aria-hidden="true" />
                  Clear
                </button>
              ) : null}
            </div>
            <Input
              id="schedule-starts-at"
              name="startsAt"
              type="datetime-local"
              value={startsInput}
              onChange={(e) => setStartsInput(e.target.value)}
              disabled={isBusy}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="schedule-ends-at" className="text-sm font-medium">
                End time <span className="text-muted-foreground">(opt.)</span>
              </label>
              {endsInput ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setEndsInput("")}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
                >
                  <X className="size-3" aria-hidden="true" />
                  Clear
                </button>
              ) : null}
            </div>
            <Input
              id="schedule-ends-at"
              name="endsAt"
              type="datetime-local"
              value={endsInput}
              onChange={(e) => setEndsInput(e.target.value)}
              disabled={isBusy}
            />
          </div>
        </div>

        {event.manualState === "closed" ? (
          <p className="text-xs text-muted-foreground">
            Voting is manually turned OFF. Saving a new schedule or end time
            will keep voting closed until you turn voting ON again.
          </p>
        ) : event.manualState === "open" ? (
          <p className="text-xs text-muted-foreground">
            Voting is manually turned ON. Updating the end time to a future
            timestamp re-arms automatic closing at that time.
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-h-5 text-sm">
            {error ? (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            ) : notice ? (
              <output className="text-emerald-700 dark:text-emerald-300">
                {notice}
              </output>
            ) : hasUnsavedChanges ? (
              <span className="text-xs text-muted-foreground">
                You have unsaved schedule changes.
              </span>
            ) : null}
          </div>
          <Button
            type="submit"
            variant="outline"
            disabled={isBusy || !hasUnsavedChanges}
          >
            <Save aria-hidden="true" />
            {isSavingSchedule ? "Saving…" : "Save schedule"}
          </Button>
        </div>
      </form>
    </section>
  );
}
