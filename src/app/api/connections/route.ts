import { NextResponse } from "next/server";
import { currentUserId } from "@/lib/auth";
import { mendeleyConfigured } from "@/lib/reference-managers";
import { getConnection } from "@/lib/reference-sync";
import { canStoreSecrets } from "@/lib/secrets";

export const dynamic = "force-dynamic";

export async function GET() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const [zotero, mendeley] = await Promise.all([getConnection(userId, "zotero"), getConnection(userId, "mendeley")]);
  return NextResponse.json({
    zotero: { available: canStoreSecrets(), connection: zotero },
    mendeley: { available: canStoreSecrets() && mendeleyConfigured(), connection: mendeley },
  });
}
