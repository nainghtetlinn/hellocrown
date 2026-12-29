export type EventManualState = "open" | "closed" | null;

export type EventStatus = "draft" | "scheduled" | "open" | "closed";

export type EventWindowInput = {
  startsAt: Date | null;
  endsAt: Date | null;
  manualState: EventManualState;
  hasOpenedVoting: boolean;
  ballotCount?: number;
};

export function resolveEventStatus(
  input: Pick<EventWindowInput, "startsAt" | "endsAt" | "manualState">,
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
  const ballotCount = input.ballotCount ?? 0;
  const status = resolveEventStatus(input, now);

  return (
    input.hasOpenedVoting ||
    status === "open" ||
    ballotCount > 0 ||
    (input.startsAt !== null &&
      now >= input.startsAt &&
      input.manualState !== "closed")
  );
}
