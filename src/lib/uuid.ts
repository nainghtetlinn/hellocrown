const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeUuid(value: unknown): string | null {
  if (typeof value !== "string" || !UUID_RE.test(value)) {
    return null;
  }
  return value.toLowerCase();
}
