import {
  requireAdmin,
  type SessionInfo,
  type SessionUser,
} from "./admin-guard";
import { auth } from "./server";

export async function getServerSession(): Promise<SessionInfo> {
  const { data } = await auth.getSession();
  if (!data?.user) return null;

  const rawUser = data.user as {
    id: string;
    email: string;
    name?: string | null;
    role?: string | null;
  };

  return {
    user: {
      id: rawUser.id,
      email: rawUser.email,
      name: rawUser.name ?? null,
      role: rawUser.role ?? null,
    },
  };
}

export async function requireAdminSession(): Promise<SessionUser> {
  const session = await getServerSession();
  return requireAdmin(session);
}
