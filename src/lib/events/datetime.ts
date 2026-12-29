function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function isoToLocalDateTimeInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function localDateTimeInputToIso(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function formatEventDateTime(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function validateScheduleWindowInputs(
  startsInput: string,
  endsInput: string,
  startsIso: string | null,
  endsIso: string | null,
): string | null {
  if (startsInput.trim() && !startsIso) {
    return "Start time must be a valid date.";
  }
  if (endsInput.trim() && !endsIso) {
    return "End time must be a valid date.";
  }
  if (startsIso && endsIso && new Date(endsIso) <= new Date(startsIso)) {
    return "End time must be after start time.";
  }
  return null;
}
