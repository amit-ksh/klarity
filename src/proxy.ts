import { getSessionCookie } from "@aws-amplifygen3/auth-js/server";
import { NextResponse, type NextRequest } from "next/server";
import { authBypass } from "./lib/auth-bypass";

const PUBLIC = new Set(["/api/billing/webhook", "/api/notifications/unsubscribe"]);

const PROTECTED = [
  /^\/projects(?:\/|$)/,
  /^\/profile(?:\/|$)/,
  /^\/settings(?:\/|$)/,
  /^\/api\/projects(?:\/|$)/,
  /^\/api\/billing(?:\/|$)/,
  /^\/invite(?:\/|$)/,
  /^\/api\/invites(?:\/|$)/,
  /^\/api\/notifications(?:\/|$)/,
  /^\/api\/connections(?:\/|$)/,
  /^\/api\/account(?:\/|$)/,
];

const isProtected = (pathname: string) =>
  !PUBLIC.has(pathname) && PROTECTED.some((pattern) => pattern.test(pathname));

/**
 * Gate protected routes on the presence of the Amplify Auth session cookie.
 * Route handlers still validate the session with `currentUserId()`.
 */
export default function proxy(req: NextRequest) {
  if (authBypass()) return NextResponse.next();
  if (!isProtected(req.nextUrl.pathname)) return NextResponse.next();

  const baseUrl = process.env.AMPLIFY_BACKEND_URL;
  const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  const session =
    baseUrl && publishableKey ? getSessionCookie(req, { baseUrl }) : null;

  if (session) return NextResponse.next();

  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const signIn = new URL("/sign-in", req.url);
  signIn.searchParams.set("redirect_url", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(signIn);
}

export const config = {
  matcher: [
    "/projects",
    "/projects/:path*",
    "/profile",
    "/profile/:path*",
    "/settings",
    "/settings/:path*",
    "/api/projects",
    "/api/projects/:path*",
    "/api/billing",
    "/api/billing/:path*",
    "/invite/:path*",
    "/api/invites/:path*",
    "/api/account",
    "/api/account/:path*",
    "/api/connections",
    "/api/connections/:path*",
    "/api/notifications",
    "/api/notifications/:path*",
  ],
};
