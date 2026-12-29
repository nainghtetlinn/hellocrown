export type SessionUser = {
  id: string;
  email: string;
  name?: string | null;
  role?: string | null;
};

export type SessionInfo = {
  user: SessionUser | null;
} | null;

export class AuthError extends Error {
  readonly code: "UNAUTHORIZED" | "FORBIDDEN";
  readonly status: 401 | 403;

  constructor(code: "UNAUTHORIZED" | "FORBIDDEN", message: string) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.status = code === "UNAUTHORIZED" ? 401 : 403;
  }
}

export function isAdminSession(session: SessionInfo): boolean {
  return session?.user?.role === "admin";
}

export function requireAdmin(session: SessionInfo): SessionUser {
  if (!session?.user) {
    throw new AuthError("UNAUTHORIZED", "Authentication required");
  }
  if (session.user.role !== "admin") {
    throw new AuthError("FORBIDDEN", "Admin access required");
  }
  return session.user;
}

export function toAuthErrorResponse(error: unknown): Response | null {
  if (error instanceof AuthError) {
    return Response.json(
      { error: error.message, code: error.code },
      { status: error.status },
    );
  }
  return null;
}
