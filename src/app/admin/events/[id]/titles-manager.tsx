"use client";

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "cn";
import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  Check,
  GripVertical,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { GenderBadge } from "@/components/gender-badge";
import { GenderSelect } from "@/components/gender-select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { type Gender, PRESET_TITLES } from "@/lib/titles/constants";
import type { TitleSummary } from "@/lib/titles/service";
import {
  createTitlesAction,
  deleteTitleAction,
  reorderTitlesAction,
  type TitleActionResult,
  updateTitleAction,
} from "./actions";

function SortableTitleRow({
  title,
  index,
  disabled,
}: {
  title: TitleSummary;
  index: number;
  disabled: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: title.id, disabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={cn(
        "flex touch-none items-center justify-between gap-3 rounded-xl border bg-background px-4 py-3 select-none",
        disabled
          ? "cursor-not-allowed opacity-70"
          : "cursor-grab active:cursor-grabbing hover:border-primary/40",
        isDragging && "z-10 border-primary shadow-md ring-2 ring-primary/20",
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <GripVertical
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums text-muted-foreground">
          {index + 1}
        </span>
        <span className="truncate font-medium">{title.name}</span>
        <GenderBadge gender={title.gender} />
      </div>
      <span className="shrink-0 text-xs text-muted-foreground">Drag</span>
    </li>
  );
}

export function TitlesManager({
  eventId,
  initialTitles,
  isRosterLocked,
  titleChoiceCounts,
}: {
  eventId: string;
  initialTitles: TitleSummary[];
  isRosterLocked: boolean;
  titleChoiceCounts: Record<string, number>;
}) {
  const router = useRouter();

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newGender, setNewGender] = useState<Gender>("male");
  const [selectedPresetNames, setSelectedPresetNames] = useState<string[]>([]);
  const [addError, setAddError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const [listError, setListError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const [editingTitle, setEditingTitle] = useState<TitleSummary | null>(null);
  const [editingName, setEditingName] = useState("");
  const [editingGender, setEditingGender] = useState<Gender>("male");
  const [editError, setEditError] = useState<string | null>(null);

  const [deletingTitle, setDeletingTitle] = useState<TitleSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [isSortMode, setIsSortMode] = useState(false);
  const [draftTitles, setDraftTitles] = useState<TitleSummary[]>(initialTitles);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 4 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 120, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  useEffect(() => {
    if (!isSortMode) {
      setDraftTitles(initialTitles);
    }
  }, [initialTitles, isSortMode]);

  useEffect(() => {
    if (isRosterLocked) {
      setIsAddOpen(false);
      setEditingTitle(null);
      setDeletingTitle(null);
      if (isSortMode) {
        setIsSortMode(false);
        setDraftTitles(initialTitles);
      }
    }
  }, [isRosterLocked, isSortMode, initialTitles]);

  const existingLowerNames = useMemo(
    () => new Set(initialTitles.map((title) => title.name.toLowerCase())),
    [initialTitles],
  );
  const unusedPresets = PRESET_TITLES.filter(
    (preset) => !existingLowerNames.has(preset.name.toLowerCase()),
  );
  const selectedPresets = unusedPresets.filter((preset) =>
    selectedPresetNames.includes(preset.name),
  );
  const allPresetsSelected =
    unusedPresets.length > 0 && selectedPresets.length === unusedPresets.length;
  const trimmedNewName = newName.trim();
  const totalTitlesToAdd =
    selectedPresets.length + (trimmedNewName.length > 0 ? 1 : 0);

  const hasOrderChanged = useMemo(() => {
    if (!isSortMode) return false;
    if (draftTitles.length !== initialTitles.length) return false;
    return draftTitles.some((title, idx) => title.id !== initialTitles[idx].id);
  }, [draftTitles, initialTitles, isSortMode]);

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
          setIsAddOpen(false);
          setEditingTitle(null);
          setDeletingTitle(null);
          setIsSortMode(false);
          router.refresh();
        } else if (result.code === "GENDER_LOCKED") {
          if (editingTitle) {
            setEditingGender(editingTitle.gender);
          }
          router.refresh();
        }
        return;
      }
      options.onSuccess?.();
      router.refresh();
    } catch {
      reportError("Network error. Try again.");
    } finally {
      setIsBusy(false);
    }
  }

  function resetAddDialog() {
    setNewName("");
    setNewGender("male");
    setSelectedPresetNames([]);
    setAddError(null);
  }

  function togglePresetTitle(presetName: string) {
    setAddError(null);
    setSelectedPresetNames((current) =>
      current.includes(presetName)
        ? current.filter((item) => item !== presetName)
        : [...current, presetName],
    );
  }

  function handleToggleAllPresets() {
    setAddError(null);
    setSelectedPresetNames(
      allPresetsSelected ? [] : unusedPresets.map((preset) => preset.name),
    );
  }

  async function handleAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isRosterLocked) return;

    const titlesToCreate: Array<{ name: string; gender: Gender }> =
      selectedPresets.map((preset) => ({
        name: preset.name,
        gender: preset.gender,
      }));

    if (trimmedNewName) {
      const lower = trimmedNewName.toLowerCase();
      if (existingLowerNames.has(lower)) {
        setAddError(
          `A title named "${trimmedNewName}" already exists in this event.`,
        );
        return;
      }
      if (
        selectedPresets.some((preset) => preset.name.toLowerCase() === lower)
      ) {
        setAddError(
          `"${trimmedNewName}" is already selected as a preset title.`,
        );
        return;
      }
      titlesToCreate.push({ name: trimmedNewName, gender: newGender });
    }

    if (titlesToCreate.length === 0) {
      setAddError("Enter a title name or select at least one preset.");
      return;
    }

    setIsAdding(true);
    await runMutation(
      () =>
        createTitlesAction({
          eventId,
          titles: titlesToCreate,
        }),
      {
        onError: setAddError,
        onSuccess: () => {
          resetAddDialog();
          setIsAddOpen(false);
        },
      },
    );
    setIsAdding(false);
  }

  function openEditDialog(title: TitleSummary) {
    if (isRosterLocked) return;
    setListError(null);
    setEditError(null);
    setEditingTitle(title);
    setEditingName(title.name);
    setEditingGender(title.gender);
  }

  async function handleEditSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isRosterLocked || !editingTitle) return;

    const trimmed = editingName.trim();
    if (!trimmed) {
      setEditError("Title name is required.");
      return;
    }

    await runMutation(
      () =>
        updateTitleAction({
          eventId,
          id: editingTitle.id,
          name: trimmed,
          ...((titleChoiceCounts[editingTitle.id] ?? 0) === 0
            ? { gender: editingGender }
            : {}),
        }),
      {
        onError: setEditError,
        onSuccess: () => {
          setEditingTitle(null);
          setEditingName("");
          setEditError(null);
        },
      },
    );
  }

  async function handleConfirmDelete() {
    if (isRosterLocked || !deletingTitle) return;
    setDeleteError(null);
    await runMutation(
      () => deleteTitleAction({ eventId, id: deletingTitle.id }),
      {
        onError: setDeleteError,
        onSuccess: () => {
          setDeletingTitle(null);
          setDeleteError(null);
        },
      },
    );
  }

  function enterSortMode() {
    if (isRosterLocked || initialTitles.length < 2) return;
    setListError(null);
    setDraftTitles(initialTitles);
    setIsSortMode(true);
  }

  function cancelSortMode() {
    setIsSortMode(false);
    setDraftTitles(initialTitles);
    setListError(null);
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    setDraftTitles((items) => {
      const oldIndex = items.findIndex((item) => item.id === active.id);
      const newIndex = items.findIndex((item) => item.id === over.id);
      if (oldIndex < 0 || newIndex < 0) return items;
      return arrayMove(items, oldIndex, newIndex);
    });
  }

  async function handleSaveSortOrder() {
    if (isRosterLocked || !hasOrderChanged) return;
    const orderedIds = draftTitles.map((title) => title.id);
    await runMutation(() => reorderTitlesAction({ eventId, orderedIds }), {
      onSuccess: () => setIsSortMode(false),
    });
  }

  const controlsDisabled = isRosterLocked || isBusy;
  const isEditingGenderLocked =
    editingTitle !== null && (titleChoiceCounts[editingTitle.id] ?? 0) > 0;
  const deletingTitleChoiceCount =
    deletingTitle !== null ? (titleChoiceCounts[deletingTitle.id] ?? 0) : 0;

  return (
    <section aria-labelledby="titles-heading">
      <Card className="shadow-sm [--card-spacing:--spacing(3.5)] sm:[--card-spacing:--spacing(6)]">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <Award className="size-5 text-primary" aria-hidden="true" />
              <CardTitle
                id="titles-heading"
                className="text-lg font-semibold tracking-tight"
              >
                Titles
              </CardTitle>
              <span className="text-sm text-muted-foreground">
                ({initialTitles.length})
              </span>
              {isSortMode ? (
                <Badge
                  variant="outline"
                  className="border-primary/30 bg-primary/10 text-primary"
                >
                  Sorting mode
                </Badge>
              ) : null}
            </div>
            <CardDescription>Order and manage event Titles.</CardDescription>
          </div>

          {!isRosterLocked ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {!isSortMode ? (
                <>
                  {initialTitles.length >= 2 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={controlsDisabled}
                      onClick={enterSortMode}
                    >
                      <ArrowUpDown
                        data-icon="inline-start"
                        aria-hidden="true"
                      />
                      Sort
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    disabled={controlsDisabled}
                    onClick={() => {
                      resetAddDialog();
                      setIsAddOpen(true);
                    }}
                  >
                    <Plus data-icon="inline-start" aria-hidden="true" />
                    Add Title
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isBusy}
                    onClick={cancelSortMode}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={controlsDisabled || !hasOrderChanged}
                    onClick={handleSaveSortOrder}
                  >
                    <Check data-icon="inline-start" aria-hidden="true" />
                    {isBusy ? "Saving…" : "Save order"}
                  </Button>
                </>
              )}
            </div>
          ) : null}
        </CardHeader>

        <CardContent className="flex flex-col gap-3 sm:gap-4">
          {isRosterLocked ? (
            <Alert className="rounded-xl border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200">
              <Lock aria-hidden="true" />
              <AlertTitle>Close voting to edit Titles.</AlertTitle>
            </Alert>
          ) : null}

          {isSortMode ? (
            <Alert className="rounded-xl border-primary/25 bg-primary/5">
              <ArrowUpDown aria-hidden="true" />
              <AlertDescription className="text-foreground">
                Drag to reorder, then click <strong>Save order</strong>.
              </AlertDescription>
            </Alert>
          ) : null}

          {listError ? (
            <Alert variant="destructive">
              <AlertTriangle aria-hidden="true" />
              <AlertDescription>{listError}</AlertDescription>
            </Alert>
          ) : null}

          {initialTitles.length === 0 ? (
            <Empty className="border p-6 sm:p-8">
              <EmptyHeader>
                <EmptyDescription>No Titles yet.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : isSortMode ? (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={draftTitles.map((title) => title.id)}
                strategy={verticalListSortingStrategy}
              >
                <ol className="flex flex-col gap-2.5">
                  {draftTitles.map((title, index) => (
                    <SortableTitleRow
                      key={title.id}
                      title={title}
                      index={index}
                      disabled={controlsDisabled}
                    />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
          ) : (
            <ol className="flex flex-col gap-2.5">
              {initialTitles.map((title, index) => (
                <li
                  key={title.id}
                  className="flex items-center justify-between gap-3 rounded-xl border bg-background px-3 py-2.5 sm:px-4 sm:py-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                    <Badge
                      variant="secondary"
                      className="size-7 shrink-0 justify-center rounded-full p-0 tabular-nums text-muted-foreground"
                    >
                      {index + 1}
                    </Badge>
                    <span className="truncate font-medium">{title.name}</span>
                    <GenderBadge gender={title.gender} />
                  </div>

                  {!isRosterLocked ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={controlsDisabled}
                            aria-label={`Actions for ${title.name}`}
                          />
                        }
                      >
                        <MoreVertical aria-hidden="true" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className="w-auto min-w-36"
                      >
                        <DropdownMenuGroup>
                          <DropdownMenuItem
                            disabled={controlsDisabled}
                            onClick={() => openEditDialog(title)}
                          >
                            <Pencil aria-hidden="true" />
                            Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={controlsDisabled}
                            onClick={() => {
                              setDeleteError(null);
                              setDeletingTitle(title);
                            }}
                          >
                            <Trash2 aria-hidden="true" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={isAddOpen}
        onOpenChange={(open) => {
          if (isBusy) return;
          setIsAddOpen(open);
          if (!open) resetAddDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Title</DialogTitle>
            <DialogDescription>
              Add a custom Title or pick presets.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAdd} className="flex flex-col gap-4">
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="new-title-name">Title name</FieldLabel>
                <Input
                  id="new-title-name"
                  name="titleName"
                  placeholder="e.g., Best Smile"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  disabled={controlsDisabled}
                  autoFocus
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="new-title-gender">Eligibility</FieldLabel>
                <GenderSelect
                  id="new-title-gender"
                  name="titleGender"
                  value={newGender}
                  onValueChange={setNewGender}
                  disabled={controlsDisabled}
                  className="w-full"
                />
              </Field>

              {unusedPresets.length > 0 ? (
                <>
                  <Separator />
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-muted-foreground">
                        Select preset Titles
                      </p>
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        disabled={controlsDisabled}
                        onClick={handleToggleAllPresets}
                      >
                        {allPresetsSelected ? "Clear" : "Select all"}
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {unusedPresets.map((preset) => {
                        const isSelected = selectedPresetNames.includes(
                          preset.name,
                        );
                        const presetId = `preset-title-${preset.name
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, "-")}`;
                        return (
                          <Label
                            key={preset.name}
                            htmlFor={presetId}
                            className={cn(
                              "inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-normal transition-colors",
                              controlsDisabled &&
                                "cursor-not-allowed opacity-50",
                              isSelected
                                ? "border-primary bg-primary/10 text-foreground"
                                : "border-border bg-background text-muted-foreground hover:text-foreground",
                            )}
                          >
                            <Checkbox
                              id={presetId}
                              checked={isSelected}
                              disabled={controlsDisabled}
                              onCheckedChange={() =>
                                togglePresetTitle(preset.name)
                              }
                            />
                            <span>{preset.name}</span>
                            <GenderBadge gender={preset.gender} />
                          </Label>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : null}

              {addError ? <FieldError>{addError}</FieldError> : null}
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={() => {
                  resetAddDialog();
                  setIsAddOpen(false);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={controlsDisabled}>
                <Plus data-icon="inline-start" aria-hidden="true" />
                {isAdding
                  ? "Adding…"
                  : totalTitlesToAdd > 1
                    ? `Add ${totalTitlesToAdd} Titles`
                    : "Add Title"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editingTitle !== null}
        onOpenChange={(open) => {
          if (isBusy) return;
          if (!open) {
            setEditingTitle(null);
            setEditingName("");
            setEditError(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Title</DialogTitle>
            <DialogDescription>Update name or eligibility.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleEditSubmit} className="flex flex-col gap-4">
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="edit-title-name">Title name</FieldLabel>
                <Input
                  id="edit-title-name"
                  aria-label="Edit title name"
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  disabled={controlsDisabled}
                  autoFocus
                />
              </Field>

              <Field
                data-disabled={
                  controlsDisabled || isEditingGenderLocked ? true : undefined
                }
              >
                <FieldLabel htmlFor="edit-title-gender">Eligibility</FieldLabel>
                <GenderSelect
                  id="edit-title-gender"
                  aria-label="Edit title eligibility"
                  value={editingGender}
                  onValueChange={setEditingGender}
                  disabled={controlsDisabled || isEditingGenderLocked}
                  aria-describedby={
                    isEditingGenderLocked
                      ? "edit-title-gender-lock-note"
                      : undefined
                  }
                  className="w-full"
                />
                {isEditingGenderLocked ? (
                  <FieldDescription id="edit-title-gender-lock-note">
                    Gender cannot be changed after votes have been recorded.
                  </FieldDescription>
                ) : null}
              </Field>

              {editError ? <FieldError>{editError}</FieldError> : null}
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={() => {
                  setEditingTitle(null);
                  setEditingName("");
                  setEditError(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={controlsDisabled}>
                {isBusy ? "Saving…" : "Save changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deletingTitle !== null}
        onOpenChange={(open) => {
          if (isBusy) return;
          if (!open) {
            setDeletingTitle(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete &ldquo;{deletingTitle?.name}&rdquo;?
            </DialogTitle>
            <DialogDescription>
              Removes this Title from the event.
            </DialogDescription>
          </DialogHeader>

          {deletingTitleChoiceCount > 0 ? (
            <Alert
              variant="destructive"
              className="border-destructive/30 bg-destructive/10"
            >
              <AlertTriangle aria-hidden="true" />
              <AlertDescription className="font-medium text-destructive">
                {deletingTitleChoiceCount} vote(s) will be permanently deleted.
              </AlertDescription>
            </Alert>
          ) : null}

          {deleteError ? (
            <Alert variant="destructive">
              <AlertTriangle aria-hidden="true" />
              <AlertDescription>{deleteError}</AlertDescription>
            </Alert>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              onClick={() => {
                setDeletingTitle(null);
                setDeleteError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={controlsDisabled}
              onClick={handleConfirmDelete}
            >
              <Trash2 data-icon="inline-start" aria-hidden="true" />
              {isBusy ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
