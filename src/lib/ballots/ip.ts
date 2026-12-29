export type HeaderReader = Pick<Headers, "get">;

export function extractClientIp(headers: HeaderReader): string {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    for (const part of forwardedFor.split(",")) {
      const candidate = part.trim();
      if (candidate.length > 0) {
        return candidate;
      }
    }
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  return "unknown";
}
