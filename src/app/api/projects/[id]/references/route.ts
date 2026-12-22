import { NextResponse, type NextRequest } from "next/server";
import { displayName, getProjectAccess } from "@/lib/access";
import { ReferenceError } from "@/lib/reference-managers";
import { deleteLink, openManager, saveLink } from "@/lib/reference-sync";
import { ReferenceLinkInput, type ReferenceLink } from "@/lib/schemas";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

/** Choose the collection this project is kept in step with, through your own account. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "references:link", 20);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  const parsed = ReferenceLinkInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a collection" }, { status: 400 });
  const { provider, collectionId } = parsed.data;
  try {
    const collections = await (await openManager(access.userId, provider)).collections();
    const collection = collections.find((c) => c.id === collectionId);
    if (!collection) return NextResponse.json({ error: "That collection no longer exists" }, { status: 404 });
    const link: ReferenceLink = {
      provider,
      collectionId,
      collectionName: collection.name,
      userId: access.userId,
      userName: displayName(access.user),
      lastSyncAt: null,
    };
    await saveLink(id, link);
    return NextResponse.json({ link });
  } catch (e) {
    if (e instanceof ReferenceError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

/** Stop syncing. Papers stay where they are on both sides. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "references:unlink", 20);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  await deleteLink(id);
  return NextResponse.json({ ok: true });
}
