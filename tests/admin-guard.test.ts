import { describe, expect, it } from "vitest";
import {
  AuthError,
  isAdminSession,
  requireAdmin,
  toAuthErrorResponse,
} from "@/lib/auth/admin-guard";
import {
  adminSession,
  nonAdminSession,
  unauthenticatedSession,
} from "./harness";

describe("admin authorization guard", () => {
  it("rejects unauthenticated callers with 401 UNAUTHORIZED", () => {
    expect(() => requireAdmin(unauthenticatedSession())).toThrow(AuthError);
    expect(() => requireAdmin({ user: null })).toThrow(AuthError);

    try {
      requireAdmin(null);
      expect.unreachable("should have thrown AuthError");
    } catch (err) {
      expect(err).toBeInstanceOf(AuthError);
      expect((err as AuthError).code).toBe("UNAUTHORIZED");
      expect((err as AuthError).status).toBe(401);
    }
  });

  it("rejects authenticated non-admin callers with 403 FORBIDDEN", () => {
    for (const session of [
      nonAdminSession(),
      nonAdminSession({ role: null }),
      nonAdminSession({ role: undefined }),
      nonAdminSession({ role: "ADMIN" }),
    ]) {
      try {
        requireAdmin(session);
        expect.unreachable("should have thrown AuthError");
      } catch (err) {
        expect(err).toBeInstanceOf(AuthError);
        expect((err as AuthError).code).toBe("FORBIDDEN");
        expect((err as AuthError).status).toBe(403);
      }
      expect(isAdminSession(session)).toBe(false);
    }
  });

  it("returns the verified admin user when role is strictly 'admin'", () => {
    const session = adminSession({ email: "organizer@university.edu" });
    expect(isAdminSession(session)).toBe(true);
    expect(requireAdmin(session)).toEqual(session!.user);
  });

  it("converts AuthError into JSON HTTP response and returns null for other errors", async () => {
    const res401 = toAuthErrorResponse(
      new AuthError("UNAUTHORIZED", "Authentication required"),
    );
    expect(res401?.status).toBe(401);
    expect(await res401?.json()).toEqual({
      error: "Authentication required",
      code: "UNAUTHORIZED",
    });

    const res403 = toAuthErrorResponse(
      new AuthError("FORBIDDEN", "Admin access required"),
    );
    expect(res403?.status).toBe(403);
    expect(await res403?.json()).toEqual({
      error: "Admin access required",
      code: "FORBIDDEN",
    });

    expect(toAuthErrorResponse(new Error("boom"))).toBeNull();
  });
});
