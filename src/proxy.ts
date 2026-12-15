import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";

const authBypass = () =>
  process.env.KLARITY_AUTH_DISABLED === "1" && process.env.KLARITY_FIXTURES === "1";

const isPublicBillingWebhook = createRouteMatcher(["/api/billing/webhook"]);
const isProtected = createRouteMatcher([
  "/projects(.*)",
  "/profile(.*)",
  "/settings(.*)",
  "/api/projects(.*)",
  "/api/billing(.*)",
]);

const authorizedParties = [
  "http://localhost:4317",
  "https://klarity-oam9t2.amplify.app",
  ...(process.env.CLERK_AUTHORIZED_PARTIES?.split(",").map((value) => value.trim()).filter(Boolean) ?? []),
];

const isDevClerk = () =>
  (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "").startsWith("pk_test_");

const hasClerkCookie = (req: NextRequest) =>
  req.cookies.getAll().some(({ name }) =>
    ["__clerk_db_jwt", "__session", "__client_uat"].some((prefix) => name.startsWith(prefix)),
  );

const clerk = clerkMiddleware(
  async (auth, req) => {
    if (isPublicBillingWebhook(req)) return;
    if (!isProtected(req)) return;

    if (req.nextUrl.pathname.startsWith("/api/")) {
      const { userId } = await auth();
      if (!userId) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      return;
    }

    const { userId } = await auth();
    if (!userId) {
      const signIn = new URL("/sign-in", req.url);
      signIn.searchParams.set("redirect_url", req.nextUrl.href);
      return NextResponse.redirect(signIn);
    }
  },
  { authorizedParties },
);

export default function proxy(req: NextRequest, event: NextFetchEvent) {
  if (authBypass()) return NextResponse.next();

  // Clerk development instances need a dev-browser cookie. Without it, Clerk
  // emits a handshake URL too large for CloudFront. Public pages load Clerk.js
  // first; this guard sends direct protected navigations there instead.
  if (
    isDevClerk() &&
    !req.nextUrl.pathname.startsWith("/api/") &&
    isProtected(req) &&
    !isPublicBillingWebhook(req) &&
    !hasClerkCookie(req)
  ) {
    const signIn = new URL("/sign-in", req.url);
    signIn.searchParams.set("redirect_url", req.nextUrl.href);
    return NextResponse.redirect(signIn);
  }

  return clerk(req, event);
}

export const config = {
  // Run Clerk only on protected routes. Public pages let Clerk.js establish
  // the development dev-browser cookie before any protected navigation.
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
  ],
};
