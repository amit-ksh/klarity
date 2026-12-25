import { NextResponse, type NextRequest } from "next/server";
import { currentUserId } from "@/lib/auth";
import { deleteConnection } from "@/lib/reference-sync";
import { REFERENCE_PROVIDERS } from "@/lib/schemas";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const blocked = guard(req, "connections:delete", 20);
  if (blocked) return blocked;
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { provider: name } = await params;
  const provider = REFERENCE_PROVIDERS.find((p) => p === name);
  if (!provider) return NextResponse.json({ error: "Unknown service" }, { status: 404 });
  await deleteConnection(userId, provider);
  return NextResponse.json({ ok: true });
}
