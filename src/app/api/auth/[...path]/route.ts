import { auth } from "@/lib/auth/server";

const authHandlers = auth.handler();

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

async function isSignUpRequest(context: RouteContext): Promise<boolean> {
  const { path } = await context.params;
  return path[0] === "sign-up";
}

function rejectSignUp(): Response {
  return Response.json(
    { error: "Public sign-up is disabled." },
    { status: 403 },
  );
}

export async function GET(request: Request, context: RouteContext) {
  if (await isSignUpRequest(context)) return rejectSignUp();
  return authHandlers.GET(request, context);
}

export async function POST(request: Request, context: RouteContext) {
  if (await isSignUpRequest(context)) return rejectSignUp();
  return authHandlers.POST(request, context);
}

export async function PUT(request: Request, context: RouteContext) {
  if (await isSignUpRequest(context)) return rejectSignUp();
  return authHandlers.PUT(request, context);
}

export async function DELETE(request: Request, context: RouteContext) {
  if (await isSignUpRequest(context)) return rejectSignUp();
  return authHandlers.DELETE(request, context);
}

export async function PATCH(request: Request, context: RouteContext) {
  if (await isSignUpRequest(context)) return rejectSignUp();
  return authHandlers.PATCH(request, context);
}
