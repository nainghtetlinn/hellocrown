import { resolveVotingStatus, type VotingWindowInput } from "./state-machine";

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

export function formatEventTime(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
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

export function validateFutureEndTimeInput(
  endsInput: string,
  endsIso: string | null,
  now: Date = new Date(),
): string | null {
  if (!endsInput.trim() && endsIso === null) {
    return null;
  }
  if (endsIso === null) {
    return "End time must be a valid date.";
  }
  const parsed = new Date(endsIso);
  if (Number.isNaN(parsed.getTime())) {
    return "End time must be a valid date.";
  }
  if (parsed <= now) {
    return "End time must be in the future.";
  }
  return null;
}

export function computeClockOffsetMs(
  serverNowIso: string,
  clientNowMs: number,
): number {
  const serverNowMs = Date.parse(serverNowIso);
  if (Number.isNaN(serverNowMs) || Number.isNaN(clientNowMs)) {
    return 0;
  }
  return serverNowMs - clientNowMs;
}

export function getRemainingMs(
  targetIso: string,
  clientNowMs: number,
  clockOffsetMs = 0,
): number {
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs) || Number.isNaN(clientNowMs)) {
    return 0;
  }
  return Math.max(0, targetMs - (clientNowMs + clockOffsetMs));
}

export function formatCountdown(remainingMs: number): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return "00m 00s";
  }

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `${days}d ${pad2(hours)}h ${pad2(minutes)}m ${pad2(seconds)}s`;
  }
  if (hours > 0) {
    return `${pad2(hours)}h ${pad2(minutes)}m ${pad2(seconds)}s`;
  }
  return `${pad2(minutes)}m ${pad2(seconds)}s`;
}

export function getVotingTimingLabel(
  input: VotingWindowInput,
  now: Date,
): string | null {
  const status = resolveVotingStatus(input, now);
  if (status === "open") {
    return input.endsAt
      ? `Closes ${formatEventDateTime(input.endsAt.toISOString())}`
      : "Ends manually";
  }
  if (input.endsAt !== null && input.endsAt <= now) {
    return `Ended ${formatEventDateTime(input.endsAt.toISOString())}`;
  }
  return null;
}
