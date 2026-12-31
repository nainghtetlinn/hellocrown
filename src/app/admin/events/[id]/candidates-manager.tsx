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
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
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
    <article className="h-full">
      <Card
        size="sm"
        className="h-full gap-0 rounded-xl bg-background py-0 [--card-spacing:--spacing(2)]"
      >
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

        <CardContent className="flex flex-col gap-0.5 py-2">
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
        </CardContent>
      </Card>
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
          <Badge variant="secondary" className="tabular-nums">
            {candidates.length}
          </Badge>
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
        <Empty className="border bg-muted/20 p-5 sm:p-6">
          <EmptyHeader>
            <EmptyDescription>No {label.toLowerCase()} yet.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : viewMode === "grid" ? (
        <div className="flex flex-wrap gap-2 sm:gap-2.5 lg:gap-3">
          {candidates.map((candidate) => (
            <div
              key={candidate.id}
              className="w-[96px] shrink-0 sm:w-[116px] lg:w-[104px]"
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
      reportError("Network error. Try again.");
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
    <section>
      <Card className="shadow-sm [--card-spacing:--spacing(3.5)] sm:[--card-spacing:--spacing(6)]">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Users className="size-5 text-primary" aria-hidden="true" />
              <CardTitle className="text-lg font-semibold tracking-tight">
                Candidates
              </CardTitle>
              <span className="text-sm text-muted-foreground">
                ({initialCandidates.length})
              </span>
            </div>
            <CardDescription>
              Unique roll number and photo (max 5 MB).
            </CardDescription>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={0}
              aria-label="Candidates view mode"
              value={[viewMode]}
              onValueChange={handleViewModeChange}
            >
              <ToggleGroupItem value="carousel" aria-label="Carousel view">
                <GalleryHorizontal
                  data-icon="inline-start"
                  aria-hidden="true"
                />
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
        </CardHeader>

        <CardContent className="flex flex-col gap-4 sm:gap-6">
          {isRosterLocked ? (
            <Alert className="rounded-xl border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200">
              <Lock aria-hidden="true" />
              <AlertTitle>Close voting to edit Candidates.</AlertTitle>
            </Alert>
          ) : null}

          {listError ? (
            <Alert variant="destructive">
              <AlertTriangle aria-hidden="true" />
              <AlertDescription>{listError}</AlertDescription>
            </Alert>
          ) : null}

          {initialCandidates.length === 0 ? (
            <Empty className="border p-6 sm:p-8">
              <EmptyHeader>
                <EmptyDescription>No candidates yet.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="flex flex-col gap-4 sm:gap-6">
              <CandidateGenderSection
                label="Male Candidates"
                candidates={maleCandidates}
                {...sharedSectionProps}
              />
              <Separator />
              <CandidateGenderSection
                label="Female Candidates"
                candidates={femaleCandidates}
                {...sharedSectionProps}
              />
            </div>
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
            <DialogTitle>Add Candidate</DialogTitle>
            <DialogDescription>
              JPEG, PNG, or WebP photo (max 5 MB).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAdd} className="flex flex-col gap-4">
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="new-candidate-name">Name</FieldLabel>
                <Input
                  id="new-candidate-name"
                  name="candidateName"
                  placeholder="e.g., Aye Chan"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  disabled={controlsDisabled}
                  autoFocus
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="new-candidate-roll-no">
                    Roll No
                  </FieldLabel>
                  <Input
                    id="new-candidate-roll-no"
                    name="candidateRollNo"
                    placeholder="e.g., 1CS-01"
                    value={newRollNo}
                    onChange={(e) => setNewRollNo(e.target.value)}
                    disabled={controlsDisabled}
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="new-candidate-gender">Gender</FieldLabel>
                  <GenderSelect
                    id="new-candidate-gender"
                    name="candidateGender"
                    value={newGender}
                    onValueChange={setNewGender}
                    disabled={controlsDisabled}
                    className="w-full"
                  />
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="new-candidate-photo">Photo</FieldLabel>
                <Input
                  ref={addFileInputRef}
                  id="new-candidate-photo"
                  name="candidatePhoto"
                  type="file"
                  accept={CANDIDATE_PHOTO_ACCEPT}
                  onChange={handleNewPhotoChange}
                  disabled={controlsDisabled}
                  className="py-1.5 file:mr-2.5 file:rounded file:border-0 file:bg-muted file:px-2 file:py-0.5 file:text-xs file:font-medium"
                />
                {newPhotoPreview ? (
                  <img
                    src={newPhotoPreview}
                    alt="Selected candidate preview"
                    className="mt-1 size-20 rounded-xl border object-cover"
                  />
                ) : null}
              </Field>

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
            <DialogDescription>Update details or photo.</DialogDescription>
          </DialogHeader>

          {editingCandidate ? (
            <form onSubmit={handleEditSubmit} className="flex flex-col gap-4">
              <FieldGroup className="gap-4">
                <div className="flex items-center gap-3">
                  <div className="size-16 shrink-0 overflow-hidden rounded-xl border bg-muted">
                    <CandidatePhoto
                      src={editingPhotoPreview ?? editingCandidate.photoUrl}
                      alt={editingName || editingCandidate.name}
                      className="aspect-square size-full"
                    />
                  </div>
                  <Field className="min-w-0 flex-1 gap-1">
                    <FieldLabel
                      htmlFor="edit-candidate-photo"
                      className="text-xs"
                    >
                      Replace photo (optional)
                    </FieldLabel>
                    <Input
                      ref={editFileInputRef}
                      id="edit-candidate-photo"
                      type="file"
                      accept={CANDIDATE_PHOTO_ACCEPT}
                      onChange={handleEditPhotoChange}
                      disabled={controlsDisabled}
                      className="py-1.5 text-xs file:mr-2 file:rounded file:border-0 file:bg-muted file:px-2 file:py-0.5 file:text-xs file:font-medium"
                    />
                  </Field>
                </div>

                <Field>
                  <FieldLabel htmlFor="edit-candidate-name">Name</FieldLabel>
                  <Input
                    id="edit-candidate-name"
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    disabled={controlsDisabled}
                    autoFocus
                  />
                </Field>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="edit-candidate-roll">
                      Roll No
                    </FieldLabel>
                    <Input
                      id="edit-candidate-roll"
                      value={editingRollNo}
                      onChange={(e) => setEditingRollNo(e.target.value)}
                      disabled={controlsDisabled}
                    />
                  </Field>

                  <Field
                    data-disabled={
                      controlsDisabled || isEditingGenderLocked
                        ? true
                        : undefined
                    }
                  >
                    <FieldLabel htmlFor="edit-candidate-gender">
                      Gender
                    </FieldLabel>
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
                      <FieldDescription id="edit-candidate-gender-lock-note">
                        Gender cannot be changed after votes have been recorded.
                      </FieldDescription>
                    ) : null}
                  </Field>
                </div>

                {editError ? <FieldError>{editError}</FieldError> : null}
              </FieldGroup>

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
              Removes this candidate and their photo.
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
