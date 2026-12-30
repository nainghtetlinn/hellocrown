export type EventStatus = "open" | "closed";

export type EventWindowInput = {
  isOpen: boolean;
  endsAt: Date | null;
};

export function resolveEventStatus(
  input: EventWindowInput,
  now: Date,
): EventStatus {
  if (input.isOpen && (input.endsAt === null || now < input.endsAt)) {
    return "open";
  }
  return "closed";
}

export function isRosterLocked(input: EventWindowInput, now: Date): boolean {
  return resolveEventStatus(input, now) === "open";
}
