import { NextResponse, type NextRequest } from "next/server";
import { displayName, getProjectAccess } from "@/lib/access";
import { editDraft, getVersion } from "@/lib/history";
import * as repo from "@/lib/repo";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

/** Bring back an earlier text as a new version. The text it replaces stays in the history. */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; versionId: string }> },
) {
  const blocked = guard(req, "versions:restore", 20);
  if (blocked) return blocked;
  const { id, versionId } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  const found = await getVersion(id, versionId);
  if (!found) return NextResponse.json({ error: "Version not found" }, { status: 404 });

  const { doc } = found.version;
  const author = { id: access.userId, name: displayName(access.user) };
  const draft = await editDraft(id, doc, found.markdown, { source: "restore", author, restoredFrom: versionId });
  if (!draft) return NextResponse.json({ error: "There is no draft to restore" }, { status: 404 });
  await repo.log(id, `${doc}-edit`, `${author.name} restored an earlier ${doc}`, { primitive: "api" });
  return NextResponse.json({ draft });
}
