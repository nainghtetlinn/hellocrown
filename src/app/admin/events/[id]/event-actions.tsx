"use client";

import { cn } from "cn";
import { Pencil, Star, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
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

  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [draftName, setDraftName] = useState(eventName);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setDraftName(eventName);
  }, [eventName]);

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
      setRenameError("Event name is required.");
      return;
    }

    setRenameError(null);
    setIsBusy(true);
    try {
      const result = await renameEventAction({ id: eventId, name: trimmed });
      if (!result.ok) {
        setRenameError(result.error);
        return;
      }
      setIsRenameOpen(false);
      router.refresh();
    } catch {
      setRenameError("Network error. Please try again.");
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
    <div className="flex flex-col gap-2 sm:items-end">
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <button
          type="button"
          role="switch"
          aria-checked={isFeatured}
          aria-label={
            isFeatured
              ? "Featured Event (click to clear)"
              : "Set as Featured Event"
          }
          disabled={isBusy}
          onClick={handleToggleFeatured}
          className={cn(
            "group inline-flex h-9 cursor-pointer items-center gap-2.5 rounded-full border px-3 text-xs font-semibold transition-all duration-200 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60",
            isFeatured
              ? "border-amber-500/50 bg-gradient-to-r from-amber-500/15 to-yellow-500/10 text-amber-700 shadow-[0_0_0_1px_rgba(245,158,11,0.35),0_0_16px_-4px_rgba(245,158,11,0.35)] hover:from-amber-500/20 hover:to-yellow-500/15 dark:text-amber-300"
              : "border-border bg-card text-muted-foreground hover:border-amber-500/40 hover:text-foreground",
          )}
        >
          <Star
            className={cn(
              "size-4 shrink-0 transition-transform duration-200 group-hover:scale-110",
              isFeatured && "fill-amber-500 text-amber-500",
            )}
            aria-hidden="true"
          />
          <span>{isFeatured ? "Featured" : "Feature event"}</span>
          <span
            aria-hidden="true"
            className={cn(
              "relative inline-flex h-[18px] w-8 items-center rounded-full transition-colors",
              isFeatured ? "bg-amber-500" : "bg-muted-foreground/30",
            )}
          >
            <span
              className={cn(
                "inline-block size-3.5 rounded-full bg-white shadow transition-transform duration-200",
                isFeatured ? "translate-x-4" : "translate-x-0.5",
              )}
            />
          </span>
        </button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isBusy}
          onClick={() => {
            setError(null);
            setRenameError(null);
            setDraftName(eventName);
            setIsRenameOpen(true);
          }}
        >
          <Pencil data-icon="inline-start" aria-hidden="true" />
          Rename
        </Button>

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
          <Trash2 data-icon="inline-start" aria-hidden="true" />
          Delete
        </Button>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <Dialog
        open={isRenameOpen}
        onOpenChange={(open) => {
          if (isBusy) return;
          setIsRenameOpen(open);
          if (!open) {
            setRenameError(null);
            setDraftName(eventName);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename Event</DialogTitle>
            <DialogDescription>
              Update the name displayed to voters and in the admin list.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRenameSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="rename-event-input"
                className="text-sm font-medium"
              >
                Event name
              </label>
              <Input
                id="rename-event-input"
                aria-label="Edit event name"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                disabled={isBusy}
                autoFocus
              />
            </div>

            {renameError ? (
              <p role="alert" className="text-sm text-destructive">
                {renameError}
              </p>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={() => {
                  setRenameError(null);
                  setDraftName(eventName);
                  setIsRenameOpen(false);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isBusy}>
                {isBusy ? "Saving…" : "Save name"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isDeleteOpen}
        onOpenChange={(open) => {
          if (isBusy) return;
          setIsDeleteOpen(open);
          if (!open) setDeleteError(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete &ldquo;{eventName}&rdquo;?</DialogTitle>
            <DialogDescription>
              This permanently deletes this event along with all of its
              candidates, photos, titles, and votes. This action cannot be
              undone.
            </DialogDescription>
          </DialogHeader>

          {isFeatured ? (
            <p className="text-sm font-medium text-foreground">
              This is currently the Featured Event. Deleting it will return the
              public homepage to its empty state.
            </p>
          ) : null}

          {deleteError ? (
            <p role="alert" className="text-sm text-destructive">
              {deleteError}
            </p>
          ) : null}

          <DialogFooter>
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
              <Trash2 data-icon="inline-start" aria-hidden="true" />
              {isBusy ? "Deleting…" : "Permanently delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
