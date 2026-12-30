"use client";

import { Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { GenderBadge } from "@/components/gender-badge";
import { GenderSelect } from "@/components/gender-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  localDateTimeInputToIso,
  validateScheduleWindowInputs,
} from "@/lib/events/datetime";
import {
  type Gender,
  PRESET_TITLES,
  type TitleDraft,
} from "@/lib/titles/constants";
import { createEventAction } from "../events/actions";

export function CreateEventForm() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [selectedPresetNames, setSelectedPresetNames] = useState<string[]>([]);
  const [customTitles, setCustomTitles] = useState<TitleDraft[]>([]);
  const [customTitleName, setCustomTitleName] = useState("");
  const [customTitleGender, setCustomTitleGender] = useState<Gender>("male");
  const [customTitleError, setCustomTitleError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const selectedCount = selectedPresetNames.length + customTitles.length;

  function togglePresetTitle(presetName: string) {
    setCustomTitleError(null);
    setSelectedPresetNames((current) => {
      if (current.includes(presetName)) {
        return current.filter((item) => item !== presetName);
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
      ...selectedPresetNames.map((item) => item.toLowerCase()),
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

  function handleRemoveCustomTitle(titleName: string) {
    setCustomTitles((current) => current.filter((t) => t.name !== titleName));
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError(null);
    setCustomTitleError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setCreateError("Event name is required.");
      return;
    }

    const startsIso = localDateTimeInputToIso(startsAt);
    const endsIso = localDateTimeInputToIso(endsAt);

    const windowError = validateScheduleWindowInputs(
      startsAt,
      endsAt,
      startsIso,
      endsIso,
    );
    if (windowError) {
      setCreateError(windowError);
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
        setIsCreating(false);
        return;
      }

      router.push(`/admin/events/${result.eventId}`);
      router.refresh();
    } catch {
      setCreateError("Network error. Please try again.");
      setIsCreating(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col">
      <section className="grid gap-4 border-t py-7 md:grid-cols-[220px_1fr] md:gap-8">
        <div>
          <span className="text-xs font-semibold tracking-wider text-primary">
            01
          </span>
          <h2 className="mt-0.5 text-sm font-semibold">Basics</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Give this fresher welcome event a clear name voters will recognize.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="event-name" className="text-sm font-medium">
            Event name
          </label>
          <Input
            id="event-name"
            name="name"
            required
            placeholder="e.g., 2026-2027 Fresher Welcome"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isCreating}
          />
        </div>
      </section>

      <section className="grid gap-4 border-t py-7 md:grid-cols-[220px_1fr] md:gap-8">
        <div>
          <span className="text-xs font-semibold tracking-wider text-primary">
            02
          </span>
          <h2 className="mt-0.5 text-sm font-semibold">Voting schedule</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Optionally set when voting opens and closes. Leave blank to keep it
            as a Draft.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="event-starts-at" className="text-sm font-medium">
              Start time <span className="text-muted-foreground">(opt.)</span>
            </label>
            <Input
              id="event-starts-at"
              name="startsAt"
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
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
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
              disabled={isCreating}
            />
          </div>
        </div>
      </section>

      <section className="grid gap-4 border-t py-7 md:grid-cols-[220px_1fr] md:gap-8">
        <div>
          <span className="text-xs font-semibold tracking-wider text-primary">
            03
          </span>
          <h2 className="mt-0.5 text-sm font-semibold">Titles</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick preset titles or add custom ones. {selectedCount}{" "}
            {selectedCount === 1 ? "title" : "titles"} selected.
          </p>
        </div>

        <fieldset disabled={isCreating} className="flex flex-col gap-4">
          <legend className="sr-only">Titles (optional)</legend>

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

          <div className="flex flex-col gap-2 border-t pt-4">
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

          {createError ? (
            <p role="alert" className="text-sm text-destructive">
              {createError}
            </p>
          ) : null}
        </fieldset>
      </section>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-6">
        <Link href="/admin" className={buttonVariants({ variant: "outline" })}>
          Cancel
        </Link>
        <Button type="submit" size="lg" disabled={isCreating}>
          <Plus aria-hidden="true" />
          {isCreating ? "Creating…" : "Create Event"}
        </Button>
      </div>
    </form>
  );
}
