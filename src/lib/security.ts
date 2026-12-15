import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { rateLimit } from "./rate-limit";

export function clientKey(req: NextRequest) {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

/**
 * Block browser requests whose Origin does not match the host serving the app.
 * Requests without an Origin (CLI, server-to-server, same-origin GET) are allowed.
 */
export function crossOriginBlock(req: NextRequest): NextResponse | null {
  const origin = req.headers.get("origin");
  if (!origin) return null;
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (host && new URL(origin).host === host) return null;
  } catch {
    /* malformed Origin */
  }
  return NextResponse.json({ error: "Cross-origin request blocked" }, { status: 403 });
}

export function rateLimitBlock(
  req: NextRequest,
  bucket: string,
  limit: number,
  windowMs = 60_000,
): NextResponse | null {
  const result = rateLimit(`${bucket}:${clientKey(req)}`, limit, windowMs);
  if (result.ok) return null;
  return NextResponse.json(
    { error: "Too many requests. Try again shortly." },
    { status: 429, headers: { "Retry-After": String(result.retryAfter) } },
  );
}

/** Convenience: same-origin + rate limit in one call. */
export function guard(req: NextRequest, bucket: string, limit: number, windowMs = 60_000) {
  return crossOriginBlock(req) ?? rateLimitBlock(req, bucket, limit, windowMs);
}
