export type EventManualState = "open" | "closed" | null;

export type EventStatus = "draft" | "scheduled" | "open" | "closed";

export type EventWindowInput = {
  startsAt: Date | null;
  endsAt: Date | null;
  manualState: EventManualState;
};

export function resolveEventStatus(
  input: EventWindowInput,
  now: Date,
): EventStatus {
  const { startsAt, endsAt, manualState } = input;

  if (manualState === "closed") {
    return "closed";
  }

  if (manualState === "open") {
    if (endsAt !== null && now >= endsAt) {
      return "closed";
    }
    return "open";
  }

  if (startsAt !== null && now < startsAt) {
    return "scheduled";
  }
  if (endsAt !== null && now >= endsAt) {
    return "closed";
  }
  if (startsAt !== null && now >= startsAt) {
    return "open";
  }
  return "draft";
}

export function isRosterLocked(input: EventWindowInput, now: Date): boolean {
  return resolveEventStatus(input, now) === "open";
}

export type VotingStatus = "open" | "closed";

export type VotingWindowInput = {
  isOpen: boolean;
  endsAt: Date | null;
};

export function resolveVotingStatus(
  input: VotingWindowInput,
  now: Date,
): VotingStatus {
  if (input.isOpen && (input.endsAt === null || now < input.endsAt)) {
    return "open";
  }
  return "closed";
}

export function isVotingRosterLocked(
  input: VotingWindowInput,
  now: Date,
): boolean {
  return resolveVotingStatus(input, now) === "open";
}
