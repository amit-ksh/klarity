import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentUserId } from "@/lib/auth";
import { checkZoteroKey, ReferenceError } from "@/lib/reference-managers";
import { saveConnection } from "@/lib/reference-sync";
import { canStoreSecrets } from "@/lib/secrets";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

const KeyInput = z.object({ key: z.string().trim().regex(/^[A-Za-z0-9]{16,64}$/) });

export async function PUT(req: NextRequest) {
  const blocked = guard(req, "connections:zotero", 10);
  if (blocked) return blocked;
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canStoreSecrets()) return NextResponse.json({ error: "Zotero isn't set up on this deployment" }, { status: 503 });
  const parsed = KeyInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That doesn't look like a Zotero key" }, { status: 400 });
  try {
    const { username, ...credential } = await checkZoteroKey(parsed.data.key);
    await saveConnection(userId, "zotero", username, credential);
    return NextResponse.json({ account: username });
  } catch (e) {
    if (e instanceof ReferenceError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
