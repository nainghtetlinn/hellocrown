"use client";

import { CalendarClock, Clock, Play, Square, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { EventStatusBadge } from "@/components/event-status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  formatEventDateTime,
  isoToLocalDateTimeInput,
  localDateTimeInputToIso,
  validateFutureEndTimeInput,
} from "@/lib/events/datetime";
import type { VotingStatus } from "@/lib/events/state-machine";
import {
  closeEventVotingAction,
  openEventVotingAction,
  updateEventEndsAtAction,
} from "../actions";

export type SerializedVotingEvent = {
  id: string;
  endsAt: string | null;
  status: VotingStatus;
  serverNow: string;
};

function EndTimeField({
  id,
  label,
  value,
  disabled,
  helperText,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  disabled: boolean;
  helperText: string;
  onChange: (next: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label} <span className="text-muted-foreground">(optional)</span>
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
        type="datetime-local"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      />
      <p className="text-xs text-muted-foreground">{helperText}</p>
    </div>
  );
}

export function VotingControl({ event }: { event: SerializedVotingEvent }) {
  const router = useRouter();

  const [isStartDialogOpen, setIsStartDialogOpen] = useState(false);
  const [startEndTimeInput, setStartEndTimeInput] = useState("");
  const [startDialogError, setStartDialogError] = useState<string | null>(null);

  const [isEditingEndTime, setIsEditingEndTime] = useState(false);
  const [editEndTimeInput, setEditEndTimeInput] = useState("");
  const [cardError, setCardError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<
    "start" | "close" | "save-end" | "clear-end" | null
  >(null);

  const isBusy = pendingAction !== null;

  useEffect(() => {
    if (event.status === "closed") {
      setIsEditingEndTime(false);
      setEditError(null);
    }
  }, [event.status]);

  const isEndedAutomatically =
    event.status === "closed" &&
    event.endsAt !== null &&
    Date.parse(event.endsAt) <= Date.parse(event.serverNow);

  function openStartDialog() {
    setCardError(null);
    setStartDialogError(null);
    setStartEndTimeInput("");
    setIsStartDialogOpen(true);
  }

  function openEndTimeEditor() {
    setCardError(null);
    setEditError(null);
    setEditEndTimeInput(isoToLocalDateTimeInput(event.endsAt));
    setIsEditingEndTime(true);
  }

  async function handleStartSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStartDialogError(null);

    const endsIso = localDateTimeInputToIso(startEndTimeInput);
    const validationError = validateFutureEndTimeInput(
      startEndTimeInput,
      endsIso,
      new Date(),
    );
    if (validationError) {
      setStartDialogError(validationError);
      return;
    }

    setPendingAction("start");
    try {
      const result = await openEventVotingAction({
        id: event.id,
        endsAt: endsIso,
      });
      if (!result.ok) {
        setStartDialogError(result.error);
        return;
      }
      setIsStartDialogOpen(false);
      setStartEndTimeInput("");
      router.refresh();
    } catch {
      setStartDialogError("Network error. Please try again.");
    } finally {
      setPendingAction(null);
    }
  }

  async function handleCloseVoting() {
    setCardError(null);
    setEditError(null);
    setPendingAction("close");
    try {
      const result = await closeEventVotingAction({ id: event.id });
      if (!result.ok) {
        setCardError(result.error);
        return;
      }
      setIsEditingEndTime(false);
      router.refresh();
    } catch {
      setCardError("Network error. Please try again.");
    } finally {
      setPendingAction(null);
    }
  }

  async function handleSaveEndTime(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setEditError(null);
    setCardError(null);

    const endsIso = localDateTimeInputToIso(editEndTimeInput);
    const validationError = validateFutureEndTimeInput(
      editEndTimeInput,
      endsIso,
      new Date(),
    );
    if (validationError) {
      setEditError(validationError);
      return;
    }

    setPendingAction("save-end");
    try {
      const result = await updateEventEndsAtAction({
        id: event.id,
        endsAt: endsIso,
      });
      if (!result.ok) {
        setEditError(result.error);
        return;
      }
      setIsEditingEndTime(false);
      router.refresh();
    } catch {
      setEditError("Network error. Please try again.");
    } finally {
      setPendingAction(null);
    }
  }

  async function handleClearEndTime() {
    setCardError(null);
    setEditError(null);
    setPendingAction("clear-end");
    try {
      const result = await updateEventEndsAtAction({
        id: event.id,
        endsAt: null,
      });
      if (!result.ok) {
        setCardError(result.error);
        return;
      }
      setIsEditingEndTime(false);
      setEditEndTimeInput("");
      router.refresh();
    } catch {
      setCardError("Network error. Please try again.");
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <section className="flex flex-col gap-5 rounded-2xl border bg-card p-6 text-card-foreground shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <CalendarClock className="size-5 text-primary" aria-hidden="true" />
            <h2 className="text-lg font-semibold tracking-tight">
              Voting Control
            </h2>
            <EventStatusBadge status={event.status} />
          </div>

          {event.status === "closed" ? (
            <p
              className="text-sm text-muted-foreground"
              suppressHydrationWarning
            >
              {isEndedAutomatically && event.endsAt
                ? `Voting ended automatically at ${formatEventDateTime(event.endsAt)}.`
                : "Voting is currently closed. Start voting when Candidates and Titles are ready."}
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
              <span
                className="inline-flex items-center gap-1.5"
                suppressHydrationWarning
              >
                <Clock className="size-4 shrink-0" aria-hidden="true" />
                {event.endsAt
                  ? `Closes automatically at ${formatEventDateTime(event.endsAt)}`
                  : "No end time — close manually"}
              </span>

              {!isEditingEndTime ? (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={isBusy}
                    onClick={openEndTimeEditor}
                  >
                    {event.endsAt ? "Edit end time" : "Set end time"}
                  </Button>
                  {event.endsAt ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      disabled={isBusy}
                      onClick={handleClearEndTime}
                    >
                      {pendingAction === "clear-end" ? "Clearing…" : "Clear"}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {event.status === "closed" ? (
            <Button type="button" disabled={isBusy} onClick={openStartDialog}>
              <Play data-icon="inline-start" aria-hidden="true" />
              Start Voting
            </Button>
          ) : (
            <Button
              type="button"
              variant="destructive"
              disabled={isBusy}
              onClick={handleCloseVoting}
            >
              <Square data-icon="inline-start" aria-hidden="true" />
              {pendingAction === "close" ? "Closing…" : "Close Voting"}
            </Button>
          )}
        </div>
      </div>

      {event.status === "open" && isEditingEndTime ? (
        <form
          onSubmit={handleSaveEndTime}
          className="flex flex-col gap-4 rounded-xl border bg-muted/30 p-4"
        >
          <EndTimeField
            id="edit-voting-ends-at"
            label="Automatic end time"
            value={editEndTimeInput}
            disabled={isBusy}
            helperText="Enter a future time to close automatically, or leave blank to close manually."
            onChange={setEditEndTimeInput}
          />

          {editError ? (
            <p role="alert" className="text-sm text-destructive">
              {editError}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isBusy}
              onClick={() => {
                setEditError(null);
                setIsEditingEndTime(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isBusy}>
              {pendingAction === "save-end" ? "Saving…" : "Save end time"}
            </Button>
          </div>
        </form>
      ) : null}

      {cardError ? (
        <p role="alert" className="text-sm text-destructive">
          {cardError}
        </p>
      ) : null}

      <Dialog
        open={isStartDialogOpen}
        onOpenChange={(open) => {
          if (isBusy) return;
          setIsStartDialogOpen(open);
          if (!open) {
            setStartDialogError(null);
            setStartEndTimeInput("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start Voting</DialogTitle>
            <DialogDescription>
              Voters will be able to submit Votes immediately. You can
              optionally schedule an automatic end time.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleStartSubmit} className="flex flex-col gap-4">
            <EndTimeField
              id="start-voting-ends-at"
              label="Automatic end time"
              value={startEndTimeInput}
              disabled={isBusy}
              helperText="Leave blank to keep voting open until you close it manually."
              onChange={setStartEndTimeInput}
            />

            {startDialogError ? (
              <p role="alert" className="text-sm text-destructive">
                {startDialogError}
              </p>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={() => {
                  setStartDialogError(null);
                  setStartEndTimeInput("");
                  setIsStartDialogOpen(false);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isBusy}>
                <Play data-icon="inline-start" aria-hidden="true" />
                {pendingAction === "start" ? "Starting…" : "Start Voting"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
