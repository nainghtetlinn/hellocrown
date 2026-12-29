"use client";

import {
  CalendarClock,
  Check,
  Pencil,
  Plus,
  Settings2,
  Star,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { EventStatusBadge } from "@/components/event-status-badge";
import { GenderBadge } from "@/components/gender-badge";
import { GenderSelect } from "@/components/gender-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AdminEventSummary } from "@/lib/events/service";
import {
  type Gender,
  PRESET_TITLES,
  type TitleDraft,
} from "@/lib/titles/constants";
import {
  type ActionResult,
  createEventAction,
  deleteEventAction,
  renameEventAction,
  setFeaturedEventAction,
} from "./events/actions";

export type SerializedAdminEvent = Omit<
  AdminEventSummary,
  "startsAt" | "endsAt" | "createdAt" | "updatedAt"
> & {
  startsAt: string | null;
  endsAt: string | null;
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

function DeleteEventDialog({
  event,
  isBusy,
  error,
  onCancel,
  onConfirm,
}: {
  event: SerializedAdminEvent | null;
  isBusy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (event && !dialog.open) {
      dialog.showModal();
    } else if (!event && dialog.open) {
      dialog.close();
    }
  }, [event]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="delete-event-dialog-title"
      onCancel={(e) => {
        if (isBusy) {
          e.preventDefault();
          return;
        }
        onCancel();
      }}
      onClose={() => {
        if (!isBusy) onCancel();
      }}
      className="m-auto w-full max-w-md rounded-2xl border bg-card p-6 text-card-foreground shadow-lg backdrop:bg-background/80 backdrop:backdrop-blur-sm"
    >
      {event ? (
        <div className="flex flex-col gap-4">
          <div>
            <h3
              id="delete-event-dialog-title"
              className="text-lg font-semibold tracking-tight"
            >
              Delete &ldquo;{event.name}&rdquo;?
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              This permanently deletes this event along with all of its
              candidates, photos, titles, and ballots. This action cannot be
              undone.
            </p>
            {event.isFeatured ? (
              <p className="mt-2 text-sm font-medium text-foreground">
                This is currently the Featured Event. Deleting it will return
                the public homepage to its empty state.
              </p>
            ) : null}
          </div>

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              onClick={onCancel}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isBusy}
              onClick={onConfirm}
            >
              <Trash2 aria-hidden="true" />
              {isBusy ? "Deleting…" : "Permanently delete"}
            </Button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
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
  const [selectedPresetNames, setSelectedPresetNames] = useState<string[]>([]);
  const [customTitles, setCustomTitles] = useState<TitleDraft[]>([]);
  const [customTitleName, setCustomTitleName] = useState("");
  const [customTitleGender, setCustomTitleGender] = useState<Gender>("male");
  const [customTitleError, setCustomTitleError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [listError, setListError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busyEventId, setBusyEventId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  const [eventPendingDelete, setEventPendingDelete] =
    useState<SerializedAdminEvent | null>(null);

  async function runListMutation(
    eventId: string,
    action: () => Promise<ActionResult>,
    options: {
      onError?: (message: string) => void;
      onSuccess?: () => void;
    } = {},
  ) {
    const reportError = options.onError ?? setListError;
    setListError(null);
    setDeleteError(null);
    setBusyEventId(eventId);
    try {
      const result = await action();
      if (!result.ok) {
        reportError(result.error);
        return;
      }
      options.onSuccess?.();
      router.refresh();
    } catch {
      reportError("Network error. Please try again.");
    } finally {
      setBusyEventId(null);
    }
  }

  function togglePresetTitle(presetName: string) {
    setCustomTitleError(null);
    setSelectedPresetNames((current) => {
      if (current.includes(presetName)) {
        return current.filter((name) => name !== presetName);
      }
      const lower = presetName.toLowerCase();
      if (customTitles.some((t) => t.name.toLowerCase() === lower)) {
        setCustomTitleError(
          `"${presetName}" is already added as a custom title. Remove it first to use the preset.`,
        );
        return current;
      }
      return [...current, presetName];
    });
  }

  function handleAddCustomTitle() {
    setCustomTitleError(null);
    const trimmed = customTitleName.trim();
    if (!trimmed) {
      setCustomTitleError("Enter a title name.");
      return;
    }

    const lower = trimmed.toLowerCase();
    const taken = new Set([
      ...selectedPresetNames.map((n) => n.toLowerCase()),
      ...customTitles.map((t) => t.name.toLowerCase()),
    ]);
    if (taken.has(lower)) {
      setCustomTitleError(`"${trimmed}" is already included for this event.`);
      return;
    }

    setCustomTitles((current) => [
      ...current,
      { name: trimmed, gender: customTitleGender },
    ]);
    setCustomTitleName("");
  }

  function handleRemoveCustomTitle(name: string) {
    setCustomTitles((current) => current.filter((t) => t.name !== name));
  }

  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError(null);
    setCustomTitleError(null);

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
    if (customTitleName.trim()) {
      setCustomTitleError(
        'Click "Add custom" to include this title, or clear the field before creating the event.',
      );
      return;
    }

    const initialTitles: TitleDraft[] = [
      ...PRESET_TITLES.filter((preset) =>
        selectedPresetNames.includes(preset.name),
      ),
      ...customTitles,
    ];

    setIsCreating(true);
    try {
      const result = await createEventAction({
        name: trimmedName,
        startsAt: startsIso,
        endsAt: endsIso,
        titles: initialTitles,
      });

      if (!result.ok) {
        setCreateError(result.error);
        return;
      }

      setNewName("");
      setNewStartsAt("");
      setNewEndsAt("");
      setSelectedPresetNames([]);
      setCustomTitles([]);
      setCustomTitleName("");
      router.refresh();
    } catch {
      setCreateError("Network error. Please try again.");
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
    const trimmed = editingName.trim();
    if (!trimmed) {
      setListError("Event name is required.");
      return;
    }

    await runListMutation(
      eventId,
      () => renameEventAction({ id: eventId, name: trimmed }),
      {
        onSuccess: () => {
          setEditingId(null);
          setEditingName("");
        },
      },
    );
  }

  async function handleToggleFeatured(event: SerializedAdminEvent) {
    await runListMutation(event.id, () =>
      setFeaturedEventAction({
        eventId: event.isFeatured ? null : event.id,
      }),
    );
  }

  async function handleConfirmDelete() {
    if (!eventPendingDelete) return;
    await runListMutation(
      eventPendingDelete.id,
      () => deleteEventAction({ id: eventPendingDelete.id }),
      {
        onError: setDeleteError,
        onSuccess: () => setEventPendingDelete(null),
      },
    );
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

        <form onSubmit={handleCreate} className="mt-5 flex flex-col gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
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
          </div>

          <fieldset
            disabled={isCreating}
            className="flex flex-col gap-4 rounded-xl border bg-muted/30 p-4"
          >
            <legend className="px-1 text-sm font-medium">
              Titles <span className="text-muted-foreground">(opt.)</span>
            </legend>

            <div className="flex flex-wrap gap-2">
              {PRESET_TITLES.map((preset) => {
                const isSelected = selectedPresetNames.includes(preset.name);
                return (
                  <label
                    key={preset.name}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors ${
                      isSelected
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => togglePresetTitle(preset.name)}
                      className="size-3.5 accent-primary"
                    />
                    <span>{preset.name}</span>
                    <GenderBadge gender={preset.gender} />
                  </label>
                );
              })}
            </div>

            <div className="flex flex-col gap-2 border-t pt-3">
              <p className="text-xs font-medium text-muted-foreground">
                Add a custom Title (strictly Male or Female)
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                  aria-label="Custom title name"
                  placeholder="e.g., Best Smile"
                  value={customTitleName}
                  onChange={(e) => setCustomTitleName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCustomTitle();
                    }
                  }}
                  className="sm:max-w-xs"
                />
                <GenderSelect
                  aria-label="Custom title gender"
                  value={customTitleGender}
                  onValueChange={setCustomTitleGender}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddCustomTitle}
                >
                  <Plus aria-hidden="true" />
                  Add custom
                </Button>
              </div>
              {customTitleError ? (
                <p role="alert" className="text-xs text-destructive">
                  {customTitleError}
                </p>
              ) : null}

              {customTitles.length > 0 ? (
                <ul className="mt-1 flex flex-wrap gap-2">
                  {customTitles.map((title) => (
                    <li
                      key={title.name}
                      className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-sm"
                    >
                      <span>{title.name}</span>
                      <GenderBadge gender={title.gender} />
                      <button
                        type="button"
                        aria-label={`Remove ${title.name}`}
                        onClick={() => handleRemoveCustomTitle(title.name)}
                        className="ml-0.5 rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {createError ? (
              <p role="alert" className="text-sm text-destructive">
                {createError}
              </p>
            ) : (
              <span className="text-xs text-muted-foreground">
                {selectedPresetNames.length + customTitles.length}{" "}
                {selectedPresetNames.length + customTitles.length === 1
                  ? "title"
                  : "titles"}{" "}
                selected
              </span>
            )}
            <Button type="submit" disabled={isCreating}>
              <Plus aria-hidden="true" />
              {isCreating ? "Creating…" : "Create Event"}
            </Button>
          </div>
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
                          <Link
                            href={`/admin/events/${event.id}`}
                            className="hover:underline"
                          >
                            {event.name}
                          </Link>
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
                    <Link
                      href={`/admin/events/${event.id}`}
                      className={buttonVariants({
                        variant: "outline",
                        size: "sm",
                      })}
                    >
                      <Settings2 aria-hidden="true" />
                      Manage Titles
                    </Link>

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
                        setDeleteError(null);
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

      <DeleteEventDialog
        event={eventPendingDelete}
        isBusy={
          eventPendingDelete !== null && busyEventId === eventPendingDelete.id
        }
        error={deleteError}
        onCancel={() => {
          setDeleteError(null);
          setEventPendingDelete(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
