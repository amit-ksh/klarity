import { NextResponse, type NextRequest } from "next/server";
import { displayName, getProjectAccess } from "@/lib/access";
import { LiveError, peek, sync } from "@/lib/live";
import { rateLimit } from "@/lib/rate-limit";
import { DraftKindSchema, LiveSyncInput } from "@/lib/schemas";
import { crossOriginBlock } from "@/lib/security";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; doc: string }> };

/** For readers: who is editing, and whether the draft has changed. */
export async function GET(_req: NextRequest, { params }: Params) {
  const { id, doc } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;
  const kind = DraftKindSchema.safeParse(doc);
  if (!kind.success) return NextResponse.json({ error: "Unknown draft" }, { status: 404 });
  return NextResponse.json(await peek(id, kind.data));
}

/** One round of live editing: send what I typed, get what others did. */
export async function POST(req: NextRequest, { params }: Params) {
  const blocked = crossOriginBlock(req);
  if (blocked) return blocked;
  const { id, doc } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  const kind = DraftKindSchema.safeParse(doc);
  if (!kind.success) return NextResponse.json({ error: "Unknown draft" }, { status: 404 });
  // Counted per person, not per address: a whole lab can share one.
  const limit = rateLimit(`live:${access.userId}`, 240, 60_000);
  if (!limit.ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  }
  const parsed = LiveSyncInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid live edit" }, { status: 400 });
  try {
    return NextResponse.json(await sync(id, kind.data, { id: access.userId, name: displayName(access.user) }, parsed.data));
  } catch (e) {
    if (e instanceof LiveError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
