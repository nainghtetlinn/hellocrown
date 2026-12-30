export const UNKNOWN_CLIENT_IP = "unknown";

export type HeaderReader = Pick<Headers, "get">;

export function extractClientIp(headers: HeaderReader): string {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    for (const part of forwardedFor.split(",")) {
      const ip = part.trim();
      if (ip.length > 0) {
        return ip;
      }
    }
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  return UNKNOWN_CLIENT_IP;
}
