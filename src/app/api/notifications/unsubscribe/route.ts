import { NextResponse, type NextRequest } from "next/server";
import { unsubscribe } from "@/lib/notifications";
import { rateLimitBlock } from "@/lib/security";

export const dynamic = "force-dynamic";

/**
 * Works without signing in, from the page or a mail app's own button. There is no GET
 * version on purpose: mail scanners open links, which would unsubscribe people.
 */
export async function POST(req: NextRequest) {
  const blocked = rateLimitBlock(req, "notifications:unsubscribe", 20);
  if (blocked) return blocked;
  const done = await unsubscribe(req.nextUrl.searchParams.get("t") ?? "");
  return done
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "This link is not valid" }, { status: 404 });
}
