"use client";

import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  GalleryHorizontal,
  ImagePlus,
  LayoutGrid,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CandidatePhoto } from "@/components/candidate-photo";
import { GenderSelect } from "@/components/gender-select";
import { Button } from "@/components/ui/button";
import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
} from "@/components/ui/carousel";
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
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  CANDIDATE_PHOTO_ACCEPT,
  CandidatePhotoValidationError,
  validateCandidatePhotoMetadata,
} from "@/lib/candidates/photo";
import type { SerializedCandidate } from "@/lib/candidates/serialize";
import type { Gender } from "@/lib/titles/constants";
import {
  type CandidateActionResult,
  createCandidateAction,
  deleteCandidateAction,
  updateCandidateAction,
} from "./actions";

function validateClientPhotoFile(file: File): string | null {
  try {
    validateCandidatePhotoMetadata({
      size: file.size,
      contentType: file.type,
    });
    return null;
  } catch (error) {
    if (error instanceof CandidatePhotoValidationError) {
      return `${error.message}.`;
    }
    return "Invalid photo file.";
  }
}

type CandidatesViewMode = "carousel" | "grid";

const VIEW_MODE_STORAGE_KEY = "hello-crown:admin-candidates-view-mode";

function CandidateCard({
  candidate,
  isRosterLocked,
  controlsDisabled,
  onStartEdit,
  onRequestDelete,
}: {
  candidate: SerializedCandidate;
  isRosterLocked: boolean;
  controlsDisabled: boolean;
  onStartEdit: (candidate: SerializedCandidate) => void;
  onRequestDelete: (candidate: SerializedCandidate) => void;
}) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border bg-background">
      <div className="relative overflow-hidden border-b bg-muted">
        <CandidatePhoto
          src={candidate.photoUrl}
          alt={`${candidate.name} (${candidate.rollNo})`}
        />
        {!isRosterLocked ? (
          <div className="absolute top-1.5 right-1.5">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon-xs"
                    disabled={controlsDisabled}
                    aria-label={`Actions for ${candidate.name}`}
                    className="rounded-full bg-background/85 text-foreground shadow-sm backdrop-blur-sm hover:bg-background"
                  />
                }
              >
                <MoreVertical aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto min-w-36">
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    disabled={controlsDisabled}
                    onClick={() => onStartEdit(candidate)}
                  >
                    <Pencil aria-hidden="true" />
                    Edit
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={controlsDisabled}
                    onClick={() => onRequestDelete(candidate)}
                  >
                    <Trash2 aria-hidden="true" />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-0.5 p-2">
        <h4
          title={candidate.name}
          className="truncate text-xs font-medium leading-snug"
        >
          {candidate.name}
        </h4>
        <p
          title={candidate.rollNo}
          className="truncate text-xs text-muted-foreground leading-snug"
        >
          {candidate.rollNo}
        </p>
      </div>
    </article>
  );
}

function CandidateGenderSection({
  label,
  candidates,
  viewMode,
  isRosterLocked,
  controlsDisabled,
  onStartEdit,
  onRequestDelete,
}: {
  label: string;
  candidates: SerializedCandidate[];
  viewMode: CandidatesViewMode;
  isRosterLocked: boolean;
  controlsDisabled: boolean;
  onStartEdit: (candidate: SerializedCandidate) => void;
  onRequestDelete: (candidate: SerializedCandidate) => void;
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  useEffect(() => {
    if (!api) return;
    const sync = () => {
      setCanPrev(api.canScrollPrev());
      setCanNext(api.canScrollNext());
    };
    sync();
    api.on("reInit", sync);
    api.on("select", sync);
    return () => {
      api.off("reInit", sync);
      api.off("select", sync);
    };
  }, [api]);

  const cardProps = {
    isRosterLocked,
    controlsDisabled,
    onStartEdit,
    onRequestDelete,
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold">{label}</h3>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
            {candidates.length}
          </span>
        </div>

        {viewMode === "carousel" && candidates.length > 1 ? (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="rounded-full"
              aria-label={`Previous ${label}`}
              disabled={!canPrev}
              onClick={() => api?.scrollPrev()}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="rounded-full"
              aria-label={`Next ${label}`}
              disabled={!canNext}
              onClick={() => api?.scrollNext()}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </div>

      {candidates.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-muted/20 p-6 text-center text-sm text-muted-foreground">
          No {label.toLowerCase()} added yet.
        </div>
      ) : viewMode === "grid" ? (
        <div className="flex flex-wrap gap-2 sm:gap-2.5 lg:gap-3">
          {candidates.map((candidate) => (
            <div
              key={candidate.id}
              className="w-[86px] shrink-0 sm:w-[116px] lg:w-[104px]"
            >
              <CandidateCard candidate={candidate} {...cardProps} />
            </div>
          ))}
        </div>
      ) : (
        <Carousel
          setApi={setApi}
          opts={{ align: "start", containScroll: "trimSnaps" }}
          className="w-full"
        >
          <CarouselContent>
            {candidates.map((candidate) => (
              <CarouselItem
                key={candidate.id}
                className="basis-[85%] sm:basis-[45%] lg:basis-[30%]"
              >
                <CandidateCard candidate={candidate} {...cardProps} />
              </CarouselItem>
            ))}
          </CarouselContent>
        </Carousel>
      )}
    </div>
  );
}

export function CandidatesManager({
  eventId,
  initialCandidates,
  isRosterLocked,
  titleChoiceCounts,
}: {
  eventId: string;
  initialCandidates: SerializedCandidate[];
  isRosterLocked: boolean;
  titleChoiceCounts: Record<string, number>;
}) {
  const router = useRouter();
  const addFileInputRef = useRef<HTMLInputElement>(null);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newRollNo, setNewRollNo] = useState("");
  const [newGender, setNewGender] = useState<Gender>("male");
  const [newPhotoFile, setNewPhotoFile] = useState<File | null>(null);
  const [newPhotoPreview, setNewPhotoPreview] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const [listError, setListError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const [editingCandidate, setEditingCandidate] =
    useState<SerializedCandidate | null>(null);
  const [editingName, setEditingName] = useState("");
  const [editingRollNo, setEditingRollNo] = useState("");
  const [editingGender, setEditingGender] = useState<Gender>("male");
  const [editingPhotoFile, setEditingPhotoFile] = useState<File | null>(null);
  const [editingPhotoPreview, setEditingPhotoPreview] = useState<string | null>(
    null,
  );

  const [deletingCandidate, setDeletingCandidate] =
    useState<SerializedCandidate | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<CandidatesViewMode>("carousel");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (saved === "carousel" || saved === "grid") {
        setViewMode(saved);
      }
    } catch {
      // Ignore storage errors (e.g., disabled storage)
    }
  }, []);

  function handleViewModeChange(values: string[]) {
    const next = values[0];
    if (next !== "carousel" && next !== "grid") return;
    setViewMode(next);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors (e.g., private browsing quota)
    }
  }

  const maleCandidates = useMemo(
    () => initialCandidates.filter((candidate) => candidate.gender === "male"),
    [initialCandidates],
  );
  const femaleCandidates = useMemo(
    () =>
      initialCandidates.filter((candidate) => candidate.gender === "female"),
    [initialCandidates],
  );

  useEffect(() => {
    return () => {
      if (newPhotoPreview) URL.revokeObjectURL(newPhotoPreview);
    };
  }, [newPhotoPreview]);

  useEffect(() => {
    return () => {
      if (editingPhotoPreview) URL.revokeObjectURL(editingPhotoPreview);
    };
  }, [editingPhotoPreview]);

  useEffect(() => {
    if (isRosterLocked) {
      setIsAddOpen(false);
      setEditingCandidate(null);
      setDeletingCandidate(null);
      setDeleteError(null);
    }
  }, [isRosterLocked]);

  function resetAddPhoto() {
    setNewPhotoFile(null);
    setNewPhotoPreview(null);
    if (addFileInputRef.current) {
      addFileInputRef.current.value = "";
    }
  }

  function resetAddDialog() {
    setNewName("");
    setNewRollNo("");
    setNewGender("male");
    setAddError(null);
    resetAddPhoto();
  }

  function resetEditState() {
    setEditingCandidate(null);
    setEditingName("");
    setEditingRollNo("");
    setEditingPhotoFile(null);
    setEditingPhotoPreview(null);
    setEditError(null);
    if (editFileInputRef.current) {
      editFileInputRef.current.value = "";
    }
  }

  async function runMutation<T extends object>(
    action: () => Promise<CandidateActionResult<T>>,
    options: {
      onError?: (message: string) => void;
      onSuccess?: () => void;
    } = {},
  ) {
    const reportError = options.onError ?? setListError;
    setListError(null);
    setAddError(null);
    setEditError(null);
    setIsBusy(true);
    try {
      const result = await action();
      if (!result.ok) {
        reportError(result.error);
        if (result.code === "ROSTER_LOCKED") {
          setIsAddOpen(false);
          resetEditState();
          setDeletingCandidate(null);
          setDeleteError(null);
          router.refresh();
        } else if (result.code === "GENDER_LOCKED") {
          if (editingCandidate) {
            setEditingGender(editingCandidate.gender);
          }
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

  function handleNewPhotoChange(e: ChangeEvent<HTMLInputElement>) {
    setAddError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      resetAddPhoto();
      return;
    }
    const validationError = validateClientPhotoFile(file);
    if (validationError) {
      setAddError(validationError);
      resetAddPhoto();
      return;
    }
    setNewPhotoFile(file);
    setNewPhotoPreview(URL.createObjectURL(file));
  }

  function handleEditPhotoChange(e: ChangeEvent<HTMLInputElement>) {
    setEditError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setEditingPhotoFile(null);
      setEditingPhotoPreview(null);
      return;
    }
    const validationError = validateClientPhotoFile(file);
    if (validationError) {
      setEditError(validationError);
      setEditingPhotoFile(null);
      setEditingPhotoPreview(null);
      if (editFileInputRef.current) {
        editFileInputRef.current.value = "";
      }
      return;
    }
    setEditingPhotoFile(file);
    setEditingPhotoPreview(URL.createObjectURL(file));
  }

  async function handleAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isRosterLocked) return;

    const trimmedName = newName.trim();
    const trimmedRollNo = newRollNo.trim();
    if (!trimmedName) {
      setAddError("Candidate name is required.");
      return;
    }
    if (!trimmedRollNo) {
      setAddError("Roll number is required.");
      return;
    }
    if (!newPhotoFile) {
      setAddError("Candidate photo is required.");
      return;
    }

    const fileError = validateClientPhotoFile(newPhotoFile);
    if (fileError) {
      setAddError(fileError);
      return;
    }

    const formData = new FormData();
    formData.set("eventId", eventId);
    formData.set("name", trimmedName);
    formData.set("rollNo", trimmedRollNo);
    formData.set("gender", newGender);
    formData.set("photo", newPhotoFile);

    setIsAdding(true);
    await runMutation(() => createCandidateAction(formData), {
      onError: setAddError,
      onSuccess: () => {
        resetAddDialog();
        setIsAddOpen(false);
      },
    });
    setIsAdding(false);
  }

  function startEdit(candidate: SerializedCandidate) {
    if (isRosterLocked) return;
    setListError(null);
    setEditError(null);
    setDeletingCandidate(null);
    setDeleteError(null);
    setEditingCandidate(candidate);
    setEditingName(candidate.name);
    setEditingRollNo(candidate.rollNo);
    setEditingGender(candidate.gender);
    setEditingPhotoFile(null);
    setEditingPhotoPreview(null);
  }

  async function handleEditSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isRosterLocked || !editingCandidate) return;

    const trimmedName = editingName.trim();
    const trimmedRollNo = editingRollNo.trim();
    if (!trimmedName) {
      setEditError("Candidate name is required.");
      return;
    }
    if (!trimmedRollNo) {
      setEditError("Roll number is required.");
      return;
    }

    const formData = new FormData();
    formData.set("eventId", eventId);
    formData.set("id", editingCandidate.id);
    formData.set("name", trimmedName);
    formData.set("rollNo", trimmedRollNo);
    if ((titleChoiceCounts[editingCandidate.id] ?? 0) === 0) {
      formData.set("gender", editingGender);
    }
    if (editingPhotoFile) {
      const fileError = validateClientPhotoFile(editingPhotoFile);
      if (fileError) {
        setEditError(fileError);
        return;
      }
      formData.set("photo", editingPhotoFile);
    }

    await runMutation(() => updateCandidateAction(formData), {
      onError: setEditError,
      onSuccess: resetEditState,
    });
  }

  async function handleConfirmDelete() {
    if (isRosterLocked || !deletingCandidate) return;
    setDeleteError(null);
    await runMutation(
      () => deleteCandidateAction({ eventId, id: deletingCandidate.id }),
      {
        onError: setDeleteError,
        onSuccess: () => {
          setDeletingCandidate(null);
          setDeleteError(null);
        },
      },
    );
  }

  const controlsDisabled = isRosterLocked || isBusy;
  const isEditingGenderLocked =
    editingCandidate !== null &&
    (titleChoiceCounts[editingCandidate.id] ?? 0) > 0;
  const deletingTitleChoiceCount =
    deletingCandidate !== null
      ? (titleChoiceCounts[deletingCandidate.id] ?? 0)
      : 0;
  const sharedSectionProps = {
    viewMode,
    isRosterLocked,
    controlsDisabled,
    onStartEdit: startEdit,
    onRequestDelete: (candidate: SerializedCandidate) => {
      setDeleteError(null);
      setDeletingCandidate(candidate);
    },
  };

  return (
    <section className="flex flex-col gap-6 rounded-2xl border bg-card p-6 text-card-foreground shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Users className="size-5 text-primary" aria-hidden="true" />
            <h2 className="text-lg font-semibold tracking-tight">Candidates</h2>
            <span className="text-sm text-muted-foreground">
              ({initialCandidates.length})
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Browse Male and Female candidates separately in carousel or grid
            view. Each Candidate needs a unique roll number and a JPEG, PNG, or
            WebP photo (max 5 MB).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ToggleGroup
            variant="outline"
            size="sm"
            spacing={0}
            aria-label="Candidates view mode"
            value={[viewMode]}
            onValueChange={handleViewModeChange}
          >
            <ToggleGroupItem value="carousel" aria-label="Carousel view">
              <GalleryHorizontal data-icon="inline-start" aria-hidden="true" />
              Carousel
            </ToggleGroupItem>
            <ToggleGroupItem value="grid" aria-label="Grid view">
              <LayoutGrid data-icon="inline-start" aria-hidden="true" />
              Grid
            </ToggleGroupItem>
          </ToggleGroup>

          {!isRosterLocked ? (
            <Button
              type="button"
              size="sm"
              className="w-fit shrink-0"
              disabled={controlsDisabled}
              onClick={() => {
                resetAddDialog();
                setIsAddOpen(true);
              }}
            >
              <Plus data-icon="inline-start" aria-hidden="true" />
              Add Candidate
            </Button>
          ) : null}
        </div>
      </div>

      {isRosterLocked ? (
        <output className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-medium">
              Voting is currently open. Close voting to edit Candidates.
            </p>
            <p className="mt-0.5 text-amber-800/90 dark:text-amber-200/90">
              Candidates cannot be added, edited, or deleted while voting is
              open. Close voting first to make changes.
            </p>
          </div>
        </output>
      ) : null}

      {listError ? (
        <p role="alert" className="text-sm text-destructive">
          {listError}
        </p>
      ) : null}

      {initialCandidates.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No candidates added to this event yet.
          {!isRosterLocked
            ? " Click Add Candidate above to add their details and photo."
            : null}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <CandidateGenderSection
            label="Male Candidates"
            candidates={maleCandidates}
            {...sharedSectionProps}
          />
          <div className="border-t" />
          <CandidateGenderSection
            label="Female Candidates"
            candidates={femaleCandidates}
            {...sharedSectionProps}
          />
        </div>
      )}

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
            <DialogTitle>Add Candidate</DialogTitle>
            <DialogDescription>
              Enter the candidate&rsquo;s details and upload a JPEG, PNG, or
              WebP photo (max 5 MB).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAdd} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="new-candidate-name"
                className="text-sm font-medium"
              >
                Name
              </label>
              <Input
                id="new-candidate-name"
                name="candidateName"
                placeholder="e.g., Aye Chan"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                disabled={controlsDisabled}
                autoFocus
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="new-candidate-roll-no"
                  className="text-sm font-medium"
                >
                  Roll No
                </label>
                <Input
                  id="new-candidate-roll-no"
                  name="candidateRollNo"
                  placeholder="e.g., 1CS-01"
                  value={newRollNo}
                  onChange={(e) => setNewRollNo(e.target.value)}
                  disabled={controlsDisabled}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="new-candidate-gender"
                  className="text-sm font-medium"
                >
                  Gender
                </label>
                <GenderSelect
                  id="new-candidate-gender"
                  name="candidateGender"
                  value={newGender}
                  onValueChange={setNewGender}
                  disabled={controlsDisabled}
                  className="w-full"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="new-candidate-photo"
                className="text-sm font-medium"
              >
                Photo
              </label>
              <input
                ref={addFileInputRef}
                id="new-candidate-photo"
                name="candidatePhoto"
                type="file"
                accept={CANDIDATE_PHOTO_ACCEPT}
                onChange={handleNewPhotoChange}
                disabled={controlsDisabled}
                className="h-9 w-full rounded-md border border-input bg-transparent px-2.5 py-1.5 text-sm file:mr-2.5 file:rounded file:border-0 file:bg-muted file:px-2 file:py-0.5 file:text-xs file:font-medium focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
              />
              {newPhotoPreview ? (
                <img
                  src={newPhotoPreview}
                  alt="Selected candidate preview"
                  className="mt-1 size-20 rounded-xl border object-cover"
                />
              ) : null}
            </div>

            {addError ? (
              <p role="alert" className="text-sm text-destructive">
                {addError}
              </p>
            ) : null}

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
                <ImagePlus data-icon="inline-start" aria-hidden="true" />
                {isAdding ? "Uploading…" : "Add Candidate"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editingCandidate !== null}
        onOpenChange={(open) => {
          if (isBusy) return;
          if (!open) resetEditState();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Candidate</DialogTitle>
            <DialogDescription>
              Update the candidate&rsquo;s details or replace their photo.
            </DialogDescription>
          </DialogHeader>

          {editingCandidate ? (
            <form onSubmit={handleEditSubmit} className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <div className="size-16 shrink-0 overflow-hidden rounded-xl border bg-muted">
                  <CandidatePhoto
                    src={editingPhotoPreview ?? editingCandidate.photoUrl}
                    alt={editingName || editingCandidate.name}
                    className="aspect-square size-full"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="edit-candidate-photo"
                    className="text-xs font-medium"
                  >
                    Replace photo (optional)
                  </label>
                  <input
                    ref={editFileInputRef}
                    id="edit-candidate-photo"
                    type="file"
                    accept={CANDIDATE_PHOTO_ACCEPT}
                    onChange={handleEditPhotoChange}
                    disabled={controlsDisabled}
                    className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-2.5 py-1.5 text-xs file:mr-2 file:rounded file:border-0 file:bg-muted file:px-2 file:py-0.5 file:text-xs file:font-medium focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="edit-candidate-name"
                  className="text-sm font-medium"
                >
                  Name
                </label>
                <Input
                  id="edit-candidate-name"
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  disabled={controlsDisabled}
                  autoFocus
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="edit-candidate-roll"
                    className="text-sm font-medium"
                  >
                    Roll No
                  </label>
                  <Input
                    id="edit-candidate-roll"
                    value={editingRollNo}
                    onChange={(e) => setEditingRollNo(e.target.value)}
                    disabled={controlsDisabled}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="edit-candidate-gender"
                    className="text-sm font-medium"
                  >
                    Gender
                  </label>
                  <GenderSelect
                    id="edit-candidate-gender"
                    value={editingGender}
                    onValueChange={setEditingGender}
                    disabled={controlsDisabled || isEditingGenderLocked}
                    aria-describedby={
                      isEditingGenderLocked
                        ? "edit-candidate-gender-lock-note"
                        : undefined
                    }
                    className="w-full"
                  />
                  {isEditingGenderLocked ? (
                    <p
                      id="edit-candidate-gender-lock-note"
                      className="text-xs text-muted-foreground"
                    >
                      Gender cannot be changed after votes have been recorded.
                    </p>
                  ) : null}
                </div>
              </div>

              {editError ? (
                <p role="alert" className="text-sm text-destructive">
                  {editError}
                </p>
              ) : null}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isBusy}
                  onClick={resetEditState}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={controlsDisabled}>
                  {isBusy ? "Saving…" : "Save changes"}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={deletingCandidate !== null}
        onOpenChange={(open) => {
          if (isBusy) return;
          if (!open) {
            setDeletingCandidate(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete &ldquo;{deletingCandidate?.name}&rdquo;?
            </DialogTitle>
            <DialogDescription>
              This removes this Candidate and their photo from the event. You
              can only delete Candidates when voting is not open.
            </DialogDescription>
          </DialogHeader>

          {deletingTitleChoiceCount > 0 ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm font-medium text-destructive"
            >
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <span>
                {deletingTitleChoiceCount} vote(s) will be permanently deleted.
              </span>
            </div>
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
                setDeletingCandidate(null);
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
