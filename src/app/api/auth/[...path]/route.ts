import { auth } from "@/lib/auth/server";

const authHandlers = auth.handler();

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

type RouteHandler = (
  request: Request,
  context: RouteContext,
) => Promise<Response>;

async function isSignUpRequest(context: RouteContext): Promise<boolean> {
  const { path } = await context.params;
  const decoded = path.map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });
  const normalized = new URL(
    `/${decoded.join("/")}`,
    "https://placeholder.local",
  ).pathname.toLowerCase();
  const segments = normalized.split("/").filter(Boolean);
  return segments[0] === "sign-up";
}

function withSignUpBlocked(handler: RouteHandler): RouteHandler {
  return async (request, context) => {
    if (await isSignUpRequest(context)) {
      return Response.json(
        { error: "Public sign-up is disabled." },
        { status: 403 },
      );
    }
    return handler(request, context);
  };
}

export const GET = withSignUpBlocked(authHandlers.GET);
export const POST = withSignUpBlocked(authHandlers.POST);
export const PUT = withSignUpBlocked(authHandlers.PUT);
export const DELETE = withSignUpBlocked(authHandlers.DELETE);
export const PATCH = withSignUpBlocked(authHandlers.PATCH);
