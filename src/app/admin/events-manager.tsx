"use client";

import {
  CalendarClock,
  Check,
  Pencil,
  Plus,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { EventStatusBadge } from "@/components/event-status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EventManualState, EventStatus } from "@/lib/events/state-machine";
import {
  createEventAction,
  deleteEventAction,
  renameEventAction,
  setFeaturedEventAction,
} from "./events/actions";

export type SerializedAdminEvent = {
  id: string;
  name: string;
  isFeatured: boolean;
  startsAt: string | null;
  endsAt: string | null;
  manualState: EventManualState;
  hasOpenedVoting: boolean;
  status: EventStatus;
  isRosterLocked: boolean;
  candidateCount: number;
  ballotCount: number;
  createdAt: string;
  updatedAt: string;
};

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

function toOptionalIso(localDateTime: string): string | null {
  const trimmed = localDateTime.trim();
  if (trimmed === "") return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function EventsManager({
  initialEvents,
}: {
  initialEvents: SerializedAdminEvent[];
}) {
  const router = useRouter();

  const [newName, setNewName] = useState("");
  const [newStartsAt, setNewStartsAt] = useState("");
  const [newEndsAt, setNewEndsAt] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [listError, setListError] = useState<string | null>(null);
  const [busyEventId, setBusyEventId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  const [eventPendingDelete, setEventPendingDelete] =
    useState<SerializedAdminEvent | null>(null);

  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError(null);

    const trimmedName = newName.trim();
    if (!trimmedName) {
      setCreateError("Event name is required.");
      return;
    }

    const startsIso = toOptionalIso(newStartsAt);
    const endsIso = toOptionalIso(newEndsAt);

    if (newStartsAt.trim() && !startsIso) {
      setCreateError("Start time must be a valid date.");
      return;
    }
    if (newEndsAt.trim() && !endsIso) {
      setCreateError("End time must be a valid date.");
      return;
    }
    if (startsIso && endsIso && new Date(endsIso) <= new Date(startsIso)) {
      setCreateError("End time must be after start time.");
      return;
    }

    setIsCreating(true);
    try {
      const result = await createEventAction({
        name: trimmedName,
        startsAt: startsIso,
        endsAt: endsIso,
      });

      if (!result.ok) {
        setCreateError(result.error);
        return;
      }

      setNewName("");
      setNewStartsAt("");
      setNewEndsAt("");
      router.refresh();
    } finally {
      setIsCreating(false);
    }
  }

  function startRename(event: SerializedAdminEvent) {
    setListError(null);
    setEditingId(event.id);
    setEditingName(event.name);
  }

  function cancelRename() {
    setEditingId(null);
    setEditingName("");
  }

  async function handleRenameSubmit(
    e: FormEvent<HTMLFormElement>,
    eventId: string,
  ) {
    e.preventDefault();
    setListError(null);

    const trimmed = editingName.trim();
    if (!trimmed) {
      setListError("Event name is required.");
      return;
    }

    setBusyEventId(eventId);
    try {
      const result = await renameEventAction({ id: eventId, name: trimmed });
      if (!result.ok) {
        setListError(result.error);
        return;
      }
      setEditingId(null);
      setEditingName("");
      router.refresh();
    } finally {
      setBusyEventId(null);
    }
  }

  async function handleToggleFeatured(event: SerializedAdminEvent) {
    setListError(null);
    setBusyEventId(event.id);
    try {
      const result = await setFeaturedEventAction({
        eventId: event.isFeatured ? null : event.id,
      });
      if (!result.ok) {
        setListError(result.error);
        return;
      }
      router.refresh();
    } finally {
      setBusyEventId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!eventPendingDelete) return;
    setListError(null);
    setBusyEventId(eventPendingDelete.id);
    try {
      const result = await deleteEventAction({ id: eventPendingDelete.id });
      if (!result.ok) {
        setListError(result.error);
        return;
      }
      setEventPendingDelete(null);
      router.refresh();
    } finally {
      setBusyEventId(null);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <section className="rounded-2xl border bg-card p-6 text-card-foreground shadow-sm">
        <h2 className="text-base font-semibold tracking-tight">
          Create an Event
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Add a fresher welcome event with an optional voting window.
        </p>

        <form onSubmit={handleCreate} className="mt-5 flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5 sm:col-span-3">
              <label htmlFor="event-name" className="text-sm font-medium">
                Event name
              </label>
              <Input
                id="event-name"
                name="name"
                required
                placeholder="e.g., 2026-2027 Fresher Welcome"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                disabled={isCreating}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="event-starts-at" className="text-sm font-medium">
                Start time <span className="text-muted-foreground">(opt.)</span>
              </label>
              <Input
                id="event-starts-at"
                name="startsAt"
                type="datetime-local"
                value={newStartsAt}
                onChange={(e) => setNewStartsAt(e.target.value)}
                disabled={isCreating}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="event-ends-at" className="text-sm font-medium">
                End time <span className="text-muted-foreground">(opt.)</span>
              </label>
              <Input
                id="event-ends-at"
                name="endsAt"
                type="datetime-local"
                value={newEndsAt}
                onChange={(e) => setNewEndsAt(e.target.value)}
                disabled={isCreating}
              />
            </div>

            <div className="flex items-end">
              <Button
                type="submit"
                disabled={isCreating}
                className="w-full sm:w-auto"
              >
                <Plus aria-hidden="true" />
                {isCreating ? "Creating…" : "Create Event"}
              </Button>
            </div>
          </div>

          {createError ? (
            <p role="alert" className="text-sm text-destructive">
              {createError}
            </p>
          ) : null}
        </form>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold tracking-tight">Events</h2>
          <span className="text-sm text-muted-foreground">
            {initialEvents.length}{" "}
            {initialEvents.length === 1 ? "event" : "events"}
          </span>
        </div>

        {listError ? (
          <p role="alert" className="text-sm text-destructive">
            {listError}
          </p>
        ) : null}

        {initialEvents.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
            No events yet. Create your first fresher welcome event above.
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {initialEvents.map((event) => {
              const isBusy = busyEventId === event.id;
              const isEditing = editingId === event.id;

              return (
                <li
                  key={event.id}
                  className="flex flex-col gap-4 rounded-2xl border bg-card p-5 text-card-foreground shadow-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    {isEditing ? (
                      <form
                        onSubmit={(e) => handleRenameSubmit(e, event.id)}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <Input
                          aria-label="Edit event name"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          disabled={isBusy}
                          className="max-w-sm"
                          autoFocus
                        />
                        <Button type="submit" size="sm" disabled={isBusy}>
                          <Check aria-hidden="true" />
                          Save
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={cancelRename}
                          disabled={isBusy}
                        >
                          <X aria-hidden="true" />
                          Cancel
                        </Button>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold tracking-tight">
                          {event.name}
                        </h3>
                        <EventStatusBadge status={event.status} />
                        {event.isFeatured ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                            <Star
                              className="size-3 fill-current"
                              aria-hidden="true"
                            />
                            Featured Event
                          </span>
                        ) : null}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        {event.candidateCount}{" "}
                        {event.candidateCount === 1
                          ? "candidate"
                          : "candidates"}{" "}
                        · {event.ballotCount}{" "}
                        {event.ballotCount === 1 ? "ballot" : "ballots"}
                      </span>
                      {event.startsAt || event.endsAt ? (
                        <span
                          className="inline-flex items-center gap-1"
                          suppressHydrationWarning
                        >
                          <CalendarClock
                            className="size-3.5"
                            aria-hidden="true"
                          />
                          {event.startsAt
                            ? `Starts ${formatDateTime(event.startsAt)}`
                            : "No start time"}
                          {" · "}
                          {event.endsAt
                            ? `Ends ${formatDateTime(event.endsAt)}`
                            : "No end time"}
                        </span>
                      ) : (
                        <span>No schedule set</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant={event.isFeatured ? "secondary" : "outline"}
                      size="sm"
                      disabled={isBusy}
                      onClick={() => handleToggleFeatured(event)}
                    >
                      <Star
                        className={event.isFeatured ? "fill-current" : ""}
                        aria-hidden="true"
                      />
                      {event.isFeatured ? "Clear featured" : "Set featured"}
                    </Button>

                    {!isEditing ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => startRename(event)}
                      >
                        <Pencil aria-hidden="true" />
                        Rename
                      </Button>
                    ) : null}

                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => {
                        setListError(null);
                        setEventPendingDelete(event);
                      }}
                    >
                      <Trash2 aria-hidden="true" />
                      Delete
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {eventPendingDelete ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-event-dialog-title"
        >
          <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border bg-card p-6 text-card-foreground shadow-lg">
            <div>
              <h3
                id="delete-event-dialog-title"
                className="text-lg font-semibold tracking-tight"
              >
                Delete &ldquo;{eventPendingDelete.name}&rdquo;?
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">
                This permanently deletes this event along with all of its
                candidates, photos, titles, and ballots. This action cannot be
                undone.
              </p>
              {eventPendingDelete.isFeatured ? (
                <p className="mt-2 text-sm font-medium text-foreground">
                  This is currently the Featured Event. Deleting it will return
                  the public homepage to its empty state.
                </p>
              ) : null}
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busyEventId === eventPendingDelete.id}
                onClick={() => setEventPendingDelete(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={busyEventId === eventPendingDelete.id}
                onClick={handleConfirmDelete}
              >
                <Trash2 aria-hidden="true" />
                {busyEventId === eventPendingDelete.id
                  ? "Deleting…"
                  : "Permanently delete"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
