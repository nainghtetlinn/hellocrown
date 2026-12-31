"use client";

import {
  AlertCircle,
  CalendarClock,
  Clock,
  Play,
  Square,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { EventStatusBadge } from "@/components/event-status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  formatEventDateTime,
  isoToLocalDateTimeInput,
  localDateTimeInputToIso,
  validateFutureEndTimeInput,
} from "@/lib/events/datetime";
import type { EventStatus } from "@/lib/events/state-machine";
import {
  type ActionResult,
  closeEventVotingAction,
  openEventVotingAction,
  updateEventEndsAtAction,
} from "../actions";

export type SerializedVotingEvent = {
  id: string;
  endsAt: string | null;
  status: EventStatus;
  serverNow: string;
};

type PendingAction = "start" | "close" | "save-end" | "clear-end";

function parseAndValidateEndTime(
  form: HTMLFormElement,
  inputId: string,
  rawValue: string,
): { ok: true; endsIso: string | null } | { ok: false; error: string } {
  const input = form.querySelector<HTMLInputElement>(`#${inputId}`);
  if (input?.validity?.badInput) {
    return { ok: false, error: "End time must be a valid date." };
  }

  const endsIso = localDateTimeInputToIso(rawValue);
  const validationError = validateFutureEndTimeInput(
    rawValue,
    endsIso,
    new Date(),
  );
  if (validationError) {
    return { ok: false, error: validationError };
  }

  return { ok: true, endsIso };
}

function EndTimeField({
  id,
  label,
  value,
  disabled,
  helperText,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  disabled: boolean;
  helperText: string;
  error?: string | null;
  onChange: (next: string) => void;
}) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <div className="flex items-center justify-between gap-2">
        <FieldLabel htmlFor={id}>
          {label} <span className="text-muted-foreground">(optional)</span>
        </FieldLabel>
        {value ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={disabled}
            onClick={() => onChange("")}
          >
            <X data-icon="inline-start" aria-hidden="true" />
            Clear
          </Button>
        ) : null}
      </div>
      <Input
        id={id}
        type="datetime-local"
        aria-invalid={error ? true : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      />
      <FieldDescription>{helperText}</FieldDescription>
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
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

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(
    null,
  );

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

  function closeStartDialog() {
    setStartDialogError(null);
    setStartEndTimeInput("");
    setIsStartDialogOpen(false);
  }

  function openEndTimeEditor() {
    setCardError(null);
    setEditError(null);
    setEditEndTimeInput(isoToLocalDateTimeInput(event.endsAt));
    setIsEditingEndTime(true);
  }

  async function runVotingAction(
    action: PendingAction,
    setError: (message: string | null) => void,
    execute: () => Promise<ActionResult>,
    onSuccess: () => void,
  ) {
    setCardError(null);
    setEditError(null);
    setStartDialogError(null);
    setPendingAction(action);

    try {
      const result = await execute();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onSuccess();
      router.refresh();
    } catch {
      setError("Network error. Try again.");
    } finally {
      setPendingAction(null);
    }
  }

  async function handleStartSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = parseAndValidateEndTime(
      e.currentTarget,
      "start-voting-ends-at",
      startEndTimeInput,
    );
    if (!parsed.ok) {
      setStartDialogError(parsed.error);
      return;
    }

    await runVotingAction(
      "start",
      setStartDialogError,
      () => openEventVotingAction({ id: event.id, endsAt: parsed.endsIso }),
      closeStartDialog,
    );
  }

  async function handleCloseVoting() {
    await runVotingAction(
      "close",
      setCardError,
      () => closeEventVotingAction({ id: event.id }),
      () => setIsEditingEndTime(false),
    );
  }

  async function handleSaveEndTime(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = parseAndValidateEndTime(
      e.currentTarget,
      "edit-voting-ends-at",
      editEndTimeInput,
    );
    if (!parsed.ok) {
      setEditError(parsed.error);
      return;
    }

    await runVotingAction(
      "save-end",
      setEditError,
      () => updateEventEndsAtAction({ id: event.id, endsAt: parsed.endsIso }),
      () => setIsEditingEndTime(false),
    );
  }

  async function handleClearEndTime() {
    await runVotingAction(
      "clear-end",
      setCardError,
      () => updateEventEndsAtAction({ id: event.id, endsAt: null }),
      () => {
        setIsEditingEndTime(false);
        setEditEndTimeInput("");
      },
    );
  }

  return (
    <section aria-labelledby="voting-control-heading">
      <Card className="shadow-sm [--card-spacing:--spacing(3.5)] sm:[--card-spacing:--spacing(6)]">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <CalendarClock
                className="size-5 text-primary"
                aria-hidden="true"
              />
              <CardTitle
                id="voting-control-heading"
                className="text-lg font-semibold tracking-tight"
              >
                Voting Control
              </CardTitle>
              <EventStatusBadge status={event.status} />
            </div>

            {event.status === "closed" ? (
              <p
                className="text-sm text-muted-foreground"
                suppressHydrationWarning
              >
                {isEndedAutomatically && event.endsAt
                  ? `Ended automatically at ${formatEventDateTime(event.endsAt)}.`
                  : "Closed. Start voting when ready."}
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
                <span
                  className="inline-flex items-center gap-1.5"
                  suppressHydrationWarning
                >
                  <Clock className="size-4 shrink-0" aria-hidden="true" />
                  {event.endsAt
                    ? `Closes ${formatEventDateTime(event.endsAt)}`
                    : "Closes manually"}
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
        </CardHeader>

        {cardError ? (
          <CardContent>
            <Alert variant="destructive">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>{cardError}</AlertDescription>
            </Alert>
          </CardContent>
        ) : null}
      </Card>

      <Dialog
        open={event.status === "open" && isEditingEndTime}
        onOpenChange={(open) => {
          if (isBusy) return;
          if (!open) {
            setEditError(null);
            setIsEditingEndTime(false);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {event.endsAt ? "Edit end time" : "Set end time"}
            </DialogTitle>
            <DialogDescription>
              Schedule an automatic close time, or leave blank to close
              manually.
            </DialogDescription>
          </DialogHeader>

          <form
            noValidate
            onSubmit={handleSaveEndTime}
            className="flex flex-col gap-4"
          >
            <FieldGroup className="gap-4">
              <EndTimeField
                id="edit-voting-ends-at"
                label="Automatic end time"
                value={editEndTimeInput}
                disabled={isBusy}
                helperText="Future time to auto-close, or leave blank."
                error={editError}
                onChange={setEditEndTimeInput}
              />
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={() => {
                  setEditError(null);
                  setIsEditingEndTime(false);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isBusy}>
                {pendingAction === "save-end" ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isStartDialogOpen}
        onOpenChange={(open) => {
          if (isBusy) return;
          if (!open) {
            closeStartDialog();
            return;
          }
          setIsStartDialogOpen(true);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start Voting</DialogTitle>
            <DialogDescription>
              Opens voting immediately. End time is optional.
            </DialogDescription>
          </DialogHeader>

          <form
            noValidate
            onSubmit={handleStartSubmit}
            className="flex flex-col gap-4"
          >
            <FieldGroup className="gap-4">
              <EndTimeField
                id="start-voting-ends-at"
                label="Automatic end time"
                value={startEndTimeInput}
                disabled={isBusy}
                helperText="Leave blank to close manually."
                error={startDialogError}
                onChange={setStartEndTimeInput}
              />
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={closeStartDialog}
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
