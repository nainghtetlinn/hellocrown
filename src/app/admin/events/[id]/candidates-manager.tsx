"use client";

import {
  Check,
  ImagePlus,
  Lock,
  Pencil,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { GenderBadge } from "@/components/gender-badge";
import { GenderSelect } from "@/components/gender-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

function CandidatePhoto({ src, alt }: { src: string; alt: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const hasError = failedSrc === src;

  if (hasError) {
    return (
      <div className="flex aspect-square w-full items-center justify-center bg-muted text-muted-foreground">
        <UserRound className="size-10" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailedSrc(src)}
      className="aspect-square w-full bg-muted object-cover"
    />
  );
}

export function CandidatesManager({
  eventId,
  initialCandidates,
  isRosterLocked,
}: {
  eventId: string;
  initialCandidates: SerializedCandidate[];
  isRosterLocked: boolean;
}) {
  const router = useRouter();
  const addFileInputRef = useRef<HTMLInputElement>(null);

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

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [editingRollNo, setEditingRollNo] = useState("");
  const [editingGender, setEditingGender] = useState<Gender>("male");
  const [editingPhotoFile, setEditingPhotoFile] = useState<File | null>(null);
  const [editingPhotoPreview, setEditingPhotoPreview] = useState<string | null>(
    null,
  );
  const editFileInputRef = useRef<HTMLInputElement>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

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

  function resetAddPhoto() {
    setNewPhotoFile(null);
    setNewPhotoPreview(null);
    if (addFileInputRef.current) {
      addFileInputRef.current.value = "";
    }
  }

  function resetEditState() {
    setEditingId(null);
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
          resetEditState();
          setConfirmDeleteId(null);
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
        setNewName("");
        setNewRollNo("");
        setNewGender("male");
        resetAddPhoto();
      },
    });
    setIsAdding(false);
  }

  function startEdit(candidate: SerializedCandidate) {
    if (isRosterLocked) return;
    setListError(null);
    setEditError(null);
    setConfirmDeleteId(null);
    setEditingId(candidate.id);
    setEditingName(candidate.name);
    setEditingRollNo(candidate.rollNo);
    setEditingGender(candidate.gender);
    setEditingPhotoFile(null);
    setEditingPhotoPreview(null);
  }

  async function handleEditSubmit(
    e: FormEvent<HTMLFormElement>,
    candidate: SerializedCandidate,
  ) {
    e.preventDefault();
    if (isRosterLocked) return;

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
    formData.set("id", candidate.id);
    formData.set("name", trimmedName);
    formData.set("rollNo", trimmedRollNo);
    formData.set("gender", editingGender);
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

  async function handleDelete(candidateId: string) {
    if (isRosterLocked) return;
    await runMutation(
      () => deleteCandidateAction({ eventId, id: candidateId }),
      {
        onSuccess: () => setConfirmDeleteId(null),
      },
    );
  }

  const controlsDisabled = isRosterLocked || isBusy;

  return (
    <section className="flex flex-col gap-6 rounded-2xl border bg-card p-6 text-card-foreground shadow-sm">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold tracking-tight">Candidates</h2>
          <span className="text-sm text-muted-foreground">
            ({initialCandidates.length})
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          Add each Candidate with a unique roll number, Male/Female gender, and
          a JPEG, PNG, or WebP photo (max 5 MB).
        </p>
      </div>

      {isRosterLocked ? (
        <output className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-medium">Candidates are permanently locked</p>
            <p className="mt-0.5 text-amber-800/90 dark:text-amber-200/90">
              Voting has already opened (or started) for this event, so
              Candidates can no longer be added, edited, or deleted — even if
              voting is currently toggled off. Deleting the entire Event is the
              only destructive change remaining.
            </p>
          </div>
        </output>
      ) : null}

      <form
        onSubmit={handleAdd}
        className="flex flex-col gap-4 rounded-xl border bg-muted/30 p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_0.9fr_9rem_1.2fr]">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="new-candidate-name" className="text-sm font-medium">
              Name
            </label>
            <Input
              id="new-candidate-name"
              name="candidateName"
              placeholder="e.g., Aye Chan"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              disabled={controlsDisabled}
            />
          </div>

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
            />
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
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {newPhotoPreview ? (
              <img
                src={newPhotoPreview}
                alt="Selected candidate preview"
                className="size-12 rounded-lg border object-cover"
              />
            ) : null}
            <p className="text-xs text-muted-foreground">
              JPEG, PNG, or WebP up to 5 MB.
            </p>
          </div>

          <Button type="submit" disabled={controlsDisabled}>
            <ImagePlus aria-hidden="true" />
            {isAdding ? "Uploading…" : "Add Candidate"}
          </Button>
        </div>

        {addError ? (
          <p role="alert" className="text-sm text-destructive">
            {addError}
          </p>
        ) : null}
      </form>

      {listError ? (
        <p role="alert" className="text-sm text-destructive">
          {listError}
        </p>
      ) : null}

      {initialCandidates.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No candidates added to this event yet.
          {!isRosterLocked
            ? " Add a candidate with their photo above to get started."
            : null}
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {initialCandidates.map((candidate) => {
            const isEditing = editingId === candidate.id;
            const isConfirmingDelete = confirmDeleteId === candidate.id;

            return (
              <li
                key={candidate.id}
                className="flex flex-col overflow-hidden rounded-xl border bg-background"
              >
                <div className="relative overflow-hidden border-b bg-muted">
                  <CandidatePhoto
                    src={
                      isEditing && editingPhotoPreview
                        ? editingPhotoPreview
                        : candidate.photoUrl
                    }
                    alt={`${candidate.name} (${candidate.rollNo})`}
                  />
                </div>

                {isEditing ? (
                  <form
                    onSubmit={(e) => handleEditSubmit(e, candidate)}
                    className="flex flex-1 flex-col gap-3 p-4"
                  >
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor={`edit-candidate-name-${candidate.id}`}
                        className="text-xs font-medium"
                      >
                        Name
                      </label>
                      <Input
                        id={`edit-candidate-name-${candidate.id}`}
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        disabled={controlsDisabled}
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor={`edit-candidate-roll-${candidate.id}`}
                        className="text-xs font-medium"
                      >
                        Roll No
                      </label>
                      <Input
                        id={`edit-candidate-roll-${candidate.id}`}
                        value={editingRollNo}
                        onChange={(e) => setEditingRollNo(e.target.value)}
                        disabled={controlsDisabled}
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor={`edit-candidate-gender-${candidate.id}`}
                        className="text-xs font-medium"
                      >
                        Gender
                      </label>
                      <GenderSelect
                        id={`edit-candidate-gender-${candidate.id}`}
                        value={editingGender}
                        onValueChange={setEditingGender}
                        disabled={controlsDisabled}
                        className="w-full"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor={`edit-candidate-photo-${candidate.id}`}
                        className="text-xs font-medium"
                      >
                        Replace photo (optional)
                      </label>
                      <input
                        ref={editFileInputRef}
                        id={`edit-candidate-photo-${candidate.id}`}
                        type="file"
                        accept={CANDIDATE_PHOTO_ACCEPT}
                        onChange={handleEditPhotoChange}
                        disabled={controlsDisabled}
                        className="h-9 w-full rounded-md border border-input bg-transparent px-2.5 py-1.5 text-xs file:mr-2 file:rounded file:border-0 file:bg-muted file:px-2 file:py-0.5 file:text-xs file:font-medium focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
                      />
                    </div>

                    {editError ? (
                      <p role="alert" className="text-xs text-destructive">
                        {editError}
                      </p>
                    ) : null}

                    <div className="mt-auto flex flex-wrap gap-2 pt-1">
                      <Button
                        type="submit"
                        size="sm"
                        disabled={controlsDisabled}
                      >
                        <Check aria-hidden="true" />
                        Save
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isBusy}
                        onClick={resetEditState}
                      >
                        <X aria-hidden="true" />
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-1 flex-col gap-3 p-4">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="truncate font-medium">
                          {candidate.name}
                        </h3>
                        <GenderBadge gender={candidate.gender} />
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Roll No: {candidate.rollNo}
                      </p>
                    </div>

                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={controlsDisabled}
                        onClick={() => startEdit(candidate)}
                      >
                        <Pencil aria-hidden="true" />
                        Edit
                      </Button>
                      {isConfirmingDelete ? (
                        <>
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            disabled={controlsDisabled}
                            onClick={() => handleDelete(candidate.id)}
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
                          onClick={() => setConfirmDeleteId(candidate.id)}
                        >
                          <Trash2 aria-hidden="true" />
                          Delete
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
