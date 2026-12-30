"use client";

import { Check, Pencil, Star, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  deleteEventAction,
  renameEventAction,
  setFeaturedEventAction,
} from "../actions";

export function EventActions({
  eventId,
  eventName,
  isFeatured,
}: {
  eventId: string;
  eventName: string;
  isFeatured: boolean;
}) {
  const router = useRouter();
  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState(eventName);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setDraftName(eventName);
  }, [eventName]);

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) return;

    if (isDeleteOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isDeleteOpen && dialog.open) {
      dialog.close();
    }
  }, [isDeleteOpen]);

  async function handleToggleFeatured() {
    setError(null);
    setIsBusy(true);
    try {
      const result = await setFeaturedEventAction({
        eventId: isFeatured ? null : eventId,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRenameSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = draftName.trim();
    if (!trimmed) {
      setError("Event name is required.");
      return;
    }

    setError(null);
    setIsBusy(true);
    try {
      const result = await renameEventAction({ id: eventId, name: trimmed });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setIsEditingName(false);
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleConfirmDelete() {
    setDeleteError(null);
    setIsBusy(true);
    try {
      const result = await deleteEventAction({ id: eventId });
      if (!result.ok) {
        setDeleteError(result.error);
        setIsBusy(false);
        return;
      }
      setIsDeleteOpen(false);
      router.push("/admin");
      router.refresh();
    } catch {
      setDeleteError("Network error. Please try again.");
      setIsBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={isFeatured ? "secondary" : "outline"}
          size="sm"
          disabled={isBusy}
          onClick={handleToggleFeatured}
        >
          <Star
            className={isFeatured ? "fill-current" : ""}
            aria-hidden="true"
          />
          {isFeatured ? "Clear featured" : "Set featured"}
        </Button>

        {!isEditingName ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={() => {
              setError(null);
              setDraftName(eventName);
              setIsEditingName(true);
            }}
          >
            <Pencil aria-hidden="true" />
            Rename
          </Button>
        ) : (
          <form
            onSubmit={handleRenameSubmit}
            className="flex flex-wrap items-center gap-2"
          >
            <Input
              aria-label="Edit event name"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              disabled={isBusy}
              className="h-8 w-56"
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
              disabled={isBusy}
              onClick={() => {
                setError(null);
                setDraftName(eventName);
                setIsEditingName(false);
              }}
            >
              <X aria-hidden="true" />
              Cancel
            </Button>
          </form>
        )}

        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={isBusy}
          onClick={() => {
            setError(null);
            setDeleteError(null);
            setIsDeleteOpen(true);
          }}
        >
          <Trash2 aria-hidden="true" />
          Delete
        </Button>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-event-dialog-title"
        onCancel={(e) => {
          if (isBusy) {
            e.preventDefault();
            return;
          }
          setIsDeleteOpen(false);
        }}
        onClose={() => {
          if (!isBusy) setIsDeleteOpen(false);
        }}
        className="m-auto w-full max-w-md rounded-2xl border bg-card p-6 text-card-foreground shadow-lg backdrop:bg-background/80 backdrop:backdrop-blur-sm"
      >
        <div className="flex flex-col gap-4">
          <div>
            <h3
              id="delete-event-dialog-title"
              className="text-lg font-semibold tracking-tight"
            >
              Delete &ldquo;{eventName}&rdquo;?
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              This permanently deletes this event along with all of its
              candidates, photos, titles, and ballots. This action cannot be
              undone.
            </p>
            {isFeatured ? (
              <p className="mt-2 text-sm font-medium text-foreground">
                This is currently the Featured Event. Deleting it will return
                the public homepage to its empty state.
              </p>
            ) : null}
          </div>

          {deleteError ? (
            <p role="alert" className="text-sm text-destructive">
              {deleteError}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              onClick={() => {
                setDeleteError(null);
                setIsDeleteOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isBusy}
              onClick={handleConfirmDelete}
            >
              <Trash2 aria-hidden="true" />
              {isBusy ? "Deleting…" : "Permanently delete"}
            </Button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
