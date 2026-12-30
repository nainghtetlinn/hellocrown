"use client";

import { cn } from "cn";
import { CalendarClock, Power, Save, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import {
  EventManualOverrideBadge,
  EventStatusBadge,
} from "@/components/event-status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  formatEventDateTime,
  isoToLocalDateTimeInput,
  localDateTimeInputToIso,
  validateScheduleWindowInputs,
} from "@/lib/events/datetime";
import type { EventManualState, EventStatus } from "@/lib/events/state-machine";
import { toggleEventVotingAction, updateEventScheduleAction } from "../actions";

export type SerializedScheduleEvent = {
  id: string;
  startsAt: string | null;
  endsAt: string | null;
  manualState: EventManualState;
  status: EventStatus;
};

type ToggleTarget = Exclude<EventManualState, null>;

function describeEffectiveWindow(event: SerializedScheduleEvent): string {
  if (event.manualState === "closed") {
    return "Manual override OFF keeps voting closed until you turn voting ON again, even if a schedule window is active or updated.";
  }
  if (event.manualState === "open") {
    if (event.status === "closed" && event.endsAt) {
      return `Voting closed automatically when the end time (${formatEventDateTime(event.endsAt)}) passed. Turn voting ON to clear it and reopen immediately, or set a future end time.`;
    }
    if (event.endsAt) {
      return `Voting is manually turned ON and will automatically close at ${formatEventDateTime(event.endsAt)}.`;
    }
    return "Voting is manually turned ON and will stay open until you turn it OFF or set a future end time.";
  }
  if (event.status === "scheduled" && event.startsAt) {
    return event.endsAt
      ? `Voting opens automatically at ${formatEventDateTime(event.startsAt)} and closes at ${formatEventDateTime(event.endsAt)}.`
      : `Voting opens automatically at ${formatEventDateTime(event.startsAt)}.`;
  }
  if (event.status === "open") {
    return event.endsAt
      ? `Voting is open on schedule and will automatically close at ${formatEventDateTime(event.endsAt)}.`
      : "Voting is open on schedule with no end time set.";
  }
  if (event.status === "closed" && event.endsAt) {
    return `The scheduled voting window ended at ${formatEventDateTime(event.endsAt)}.`;
  }
  return "No start time is configured yet. Set a schedule below or turn voting ON manually.";
}

function ScheduleDateField({
  id,
  name,
  label,
  value,
  disabled,
  onChange,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  disabled: boolean;
  onChange: (next: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label} <span className="text-muted-foreground">(opt.)</span>
        </label>
        {value ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange("")}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
          >
            <X className="size-3" aria-hidden="true" />
            Clear
          </button>
        ) : null}
      </div>
      <Input
        id={id}
        name={name}
        type="datetime-local"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      />
    </div>
  );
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
  const [pendingToggle, setPendingToggle] = useState<EventManualState>(null);

  useEffect(() => {
    const nextStarts = isoToLocalDateTimeInput(event.startsAt);
    setStartsInput(nextStarts);
    setSyncedStartsLocal(nextStarts);
  }, [event.startsAt]);

  useEffect(() => {
    const nextEnds = isoToLocalDateTimeInput(event.endsAt);
    setEndsInput(nextEnds);
    setSyncedEndsLocal(nextEnds);
  }, [event.endsAt]);

  useEffect(() => {
    setIsEndsAtPast(
      event.endsAt !== null &&
        ((event.manualState === "open" && event.status === "closed") ||
          new Date(event.endsAt).getTime() <= Date.now()),
    );
  }, [event.endsAt, event.manualState, event.status]);

  const isBusy = isSavingSchedule || pendingToggle !== null;
  const hasUnsavedChanges =
    startsInput !== syncedStartsLocal || endsInput !== syncedEndsLocal;
  const isVotingOpen = event.status === "open";
  const willClearExpiredEnd =
    !isVotingOpen && event.endsAt !== null && isEndsAtPast;

  async function handleToggle(targetState: ToggleTarget) {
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
        setNotice(
          hadEndsAt && result.endsAt === null
            ? "Voting is now ON. The expired end time was cleared so voting stays open immediately."
            : "Voting is now ON.",
        );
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

    const validationError = validateScheduleWindowInputs(
      startsInput,
      endsInput,
      startsIso,
      endsIso,
    );
    if (validationError) {
      setError(validationError);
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
          <CalendarClock className="size-5 text-primary" aria-hidden="true" />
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

        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="text-xs font-semibold">
              {isVotingOpen ? "Voting is ON" : "Voting is OFF"}
            </p>
            <p className="text-xs text-muted-foreground">
              {pendingToggle !== null
                ? pendingToggle === "open"
                  ? "Opening…"
                  : "Closing…"
                : `Click to turn ${isVotingOpen ? "OFF" : "ON"}`}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isVotingOpen}
            aria-label={isVotingOpen ? "Turn voting OFF" : "Turn voting ON"}
            disabled={isBusy}
            onClick={() => handleToggle(isVotingOpen ? "closed" : "open")}
            className={cn(
              "inline-flex h-10 shrink-0 cursor-pointer items-center gap-2.5 rounded-full border px-3.5 text-xs font-semibold transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60",
              isVotingOpen
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                : "border-border bg-secondary text-muted-foreground hover:text-foreground",
            )}
          >
            <Power className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{isVotingOpen ? "ON" : "OFF"}</span>
            <span
              aria-hidden="true"
              className={cn(
                "relative inline-flex h-5 w-9 items-center rounded-full transition-colors",
                isVotingOpen ? "bg-emerald-500" : "bg-muted-foreground/35",
              )}
            >
              <span
                className={cn(
                  "inline-block size-4 rounded-full bg-white shadow transition-transform duration-200",
                  isVotingOpen ? "translate-x-[18px]" : "translate-x-0.5",
                )}
              />
            </span>
          </button>
        </div>
      </div>

      <form onSubmit={handleSaveSchedule} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <ScheduleDateField
            id="schedule-starts-at"
            name="startsAt"
            label="Start time"
            value={startsInput}
            disabled={isBusy}
            onChange={setStartsInput}
          />
          <ScheduleDateField
            id="schedule-ends-at"
            name="endsAt"
            label="End time"
            value={endsInput}
            disabled={isBusy}
            onChange={setEndsInput}
          />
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
