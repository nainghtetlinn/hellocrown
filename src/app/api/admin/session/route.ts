import { toAuthErrorResponse } from "@/lib/auth/admin-guard";
import { requireAdminSession } from "@/lib/auth/session";

export async function GET() {
  try {
    const admin = await requireAdminSession();
    return Response.json({
      user: {
        id: admin.id,
        email: admin.email,
        name: admin.name ?? null,
        role: admin.role,
      },
    });
  } catch (error) {
    const authResponse = toAuthErrorResponse(error);
    if (authResponse) return authResponse;
    throw error;
  }
}
