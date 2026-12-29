"use client";

import {
  ArrowDown,
  ArrowUp,
  Check,
  Lock,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { GenderBadge } from "@/components/gender-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type Gender, PRESET_TITLES } from "@/lib/titles/constants";
import type { TitleSummary } from "@/lib/titles/service";
import {
  createTitleAction,
  deleteTitleAction,
  reorderTitlesAction,
  type TitleActionResult,
  updateTitleAction,
} from "./actions";

const SELECT_CLASS_NAME =
  "h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50";

export function TitlesManager({
  eventId,
  initialTitles,
  isRosterLocked,
}: {
  eventId: string;
  initialTitles: TitleSummary[];
  isRosterLocked: boolean;
}) {
  const router = useRouter();

  const [newName, setNewName] = useState("");
  const [newGender, setNewGender] = useState<Gender>("male");
  const [addError, setAddError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const [listError, setListError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [editingGender, setEditingGender] = useState<Gender>("male");

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const existingLowerNames = new Set(
    initialTitles.map((title) => title.name.toLowerCase()),
  );
  const unusedPresets = PRESET_TITLES.filter(
    (preset) => !existingLowerNames.has(preset.name.toLowerCase()),
  );

  async function runMutation<T extends object>(
    action: () => Promise<TitleActionResult<T>>,
    options: {
      onError?: (message: string) => void;
      onSuccess?: () => void;
    } = {},
  ) {
    const reportError = options.onError ?? setListError;
    setListError(null);
    setAddError(null);
    setIsBusy(true);
    try {
      const result = await action();
      if (!result.ok) {
        reportError(result.error);
        if (result.code === "ROSTER_LOCKED") {
          router.refresh();
        }
        return;
      }
      options.onSuccess?.();
      router.refresh();
    } catch {
      reportError("Network error. Please try again.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isRosterLocked) return;

    const trimmed = newName.trim();
    if (!trimmed) {
      setAddError("Title name is required.");
      return;
    }
    if (existingLowerNames.has(trimmed.toLowerCase())) {
      setAddError(`A title named "${trimmed}" already exists in this event.`);
      return;
    }

    setIsAdding(true);
    await runMutation(
      () =>
        createTitleAction({
          eventId,
          name: trimmed,
          gender: newGender,
        }),
      {
        onError: setAddError,
        onSuccess: () => setNewName(""),
      },
    );
    setIsAdding(false);
  }

  async function handleQuickAddPreset(name: string, gender: Gender) {
    if (isRosterLocked) return;
    await runMutation(() => createTitleAction({ eventId, name, gender }), {
      onError: setAddError,
    });
  }

  function startEdit(title: TitleSummary) {
    if (isRosterLocked) return;
    setListError(null);
    setConfirmDeleteId(null);
    setEditingId(title.id);
    setEditingName(title.name);
    setEditingGender(title.gender);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditingName("");
  }

  async function handleEditSubmit(
    e: FormEvent<HTMLFormElement>,
    title: TitleSummary,
  ) {
    e.preventDefault();
    if (isRosterLocked) return;

    const trimmed = editingName.trim();
    if (!trimmed) {
      setListError("Title name is required.");
      return;
    }

    await runMutation(
      () =>
        updateTitleAction({
          eventId,
          id: title.id,
          name: trimmed,
          gender: editingGender,
        }),
      {
        onSuccess: () => {
          setEditingId(null);
          setEditingName("");
        },
      },
    );
  }

  async function handleMove(index: number, direction: -1 | 1) {
    if (isRosterLocked) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= initialTitles.length) return;

    const orderedIds = initialTitles.map((t) => t.id);
    const [moved] = orderedIds.splice(index, 1);
    orderedIds.splice(targetIndex, 0, moved);

    await runMutation(() => reorderTitlesAction({ eventId, orderedIds }));
  }

  async function handleDelete(titleId: string) {
    if (isRosterLocked) return;
    await runMutation(() => deleteTitleAction({ eventId, id: titleId }), {
      onSuccess: () => setConfirmDeleteId(null),
    });
  }

  const controlsDisabled = isRosterLocked || isBusy;

  return (
    <section className="flex flex-col gap-6 rounded-2xl border bg-card p-6 text-card-foreground shadow-sm">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold tracking-tight">Titles</h2>
          <span className="text-sm text-muted-foreground">
            ({initialTitles.length})
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          Each Title restricts eligibility to either Male or Female candidates.
          Candidates matching the gender rule are automatically eligible.
        </p>
      </div>

      {isRosterLocked ? (
        <output className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-medium">Roster is permanently locked</p>
            <p className="mt-0.5 text-amber-800/90 dark:text-amber-200/90">
              Voting has already opened (or started) for this event, so Titles
              can no longer be added, renamed, reordered, or deleted — even if
              voting is currently toggled off.
            </p>
          </div>
        </output>
      ) : null}

      <div className="flex flex-col gap-4 rounded-xl border bg-muted/30 p-4">
        <form onSubmit={handleAdd} className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-title-name" className="text-sm font-medium">
                Add a Title
              </label>
              <Input
                id="new-title-name"
                name="titleName"
                placeholder="e.g., Best Smile"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                disabled={controlsDisabled}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-title-gender" className="text-sm font-medium">
                Eligibility
              </label>
              <select
                id="new-title-gender"
                name="titleGender"
                value={newGender}
                onChange={(e) => setNewGender(e.target.value as Gender)}
                disabled={controlsDisabled}
                className={SELECT_CLASS_NAME}
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </div>

            <Button type="submit" disabled={controlsDisabled}>
              <Plus aria-hidden="true" />
              {isAdding ? "Adding…" : "Add Title"}
            </Button>
          </div>

          {addError ? (
            <p role="alert" className="text-sm text-destructive">
              {addError}
            </p>
          ) : null}
        </form>

        {unusedPresets.length > 0 ? (
          <div className="flex flex-col gap-2 border-t pt-3">
            <p className="text-xs font-medium text-muted-foreground">
              Quick-add preset Titles
            </p>
            <div className="flex flex-wrap gap-2">
              {unusedPresets.map((preset) => (
                <Button
                  key={preset.name}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={controlsDisabled}
                  onClick={() =>
                    handleQuickAddPreset(preset.name, preset.gender)
                  }
                >
                  <Plus aria-hidden="true" />
                  {preset.name}
                  <span className="text-xs text-muted-foreground">
                    ({preset.gender === "male" ? "Male" : "Female"})
                  </span>
                </Button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {listError ? (
        <p role="alert" className="text-sm text-destructive">
          {listError}
        </p>
      ) : null}

      {initialTitles.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No titles configured for this event yet.
          {!isRosterLocked
            ? " Add a preset or custom title above to get started."
            : null}
        </div>
      ) : (
        <ol className="flex flex-col gap-2.5">
          {initialTitles.map((title, index) => {
            const isEditing = editingId === title.id;
            const isConfirmingDelete = confirmDeleteId === title.id;

            return (
              <li
                key={title.id}
                className="flex flex-col gap-3 rounded-xl border bg-background p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => handleEditSubmit(e, title)}
                    className="flex flex-1 flex-wrap items-center gap-2"
                  >
                    <Input
                      aria-label="Edit title name"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      disabled={controlsDisabled}
                      className="max-w-xs"
                      autoFocus
                    />
                    <select
                      aria-label="Edit title eligibility"
                      value={editingGender}
                      onChange={(e) =>
                        setEditingGender(e.target.value as Gender)
                      }
                      disabled={controlsDisabled}
                      className={SELECT_CLASS_NAME}
                    >
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                    </select>
                    <Button type="submit" size="sm" disabled={controlsDisabled}>
                      <Check aria-hidden="true" />
                      Save
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isBusy}
                      onClick={cancelEdit}
                    >
                      <X aria-hidden="true" />
                      Cancel
                    </Button>
                  </form>
                ) : (
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                      {index + 1}
                    </span>
                    <span className="truncate font-medium">{title.name}</span>
                    <GenderBadge gender={title.gender} />
                  </div>
                )}

                {!isEditing ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Move ${title.name} up`}
                      disabled={controlsDisabled || index === 0}
                      onClick={() => handleMove(index, -1)}
                    >
                      <ArrowUp aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Move ${title.name} down`}
                      disabled={
                        controlsDisabled || index === initialTitles.length - 1
                      }
                      onClick={() => handleMove(index, 1)}
                    >
                      <ArrowDown aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={controlsDisabled}
                      onClick={() => startEdit(title)}
                    >
                      <Pencil aria-hidden="true" />
                      Rename
                    </Button>
                    {isConfirmingDelete ? (
                      <>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={controlsDisabled}
                          onClick={() => handleDelete(title.id)}
                        >
                          Confirm delete
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={controlsDisabled}
                        onClick={() => setConfirmDeleteId(title.id)}
                      >
                        <Trash2 aria-hidden="true" />
                        Delete
                      </Button>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
