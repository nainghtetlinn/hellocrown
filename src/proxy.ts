import { auth } from "@/lib/auth/server";

export default auth.middleware({
  loginUrl: "/admin/login",
  publicRoutes: ["/", "/admin/login", "/admin/sign-up"],
});

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
