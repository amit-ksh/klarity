import { NextResponse, type NextRequest } from "next/server";
import { UpdateDraftInput } from "@/lib/schemas";
import * as repo from "@/lib/repo";
import { displayName, getProjectAccess } from "@/lib/access";
import { DraftConflict, editDraft } from "@/lib/history";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "manuscript:edit", 30);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = UpdateDraftInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Manuscript text is required" }, { status: 400 });
  }
  const author = { id: access.userId, name: displayName(access.user) };
  let manuscript;
  try {
    manuscript = await editDraft(
      id,
      "manuscript",
      parsed.data.markdown,
      { source: "edit", author },
      parsed.data.baseVersion,
    );
  } catch (e) {
    if (!(e instanceof DraftConflict)) throw e;
    return NextResponse.json(
      { error: "Someone else saved a newer version while you were editing.", current: e.current },
      { status: 409 },
    );
  }
  if (!manuscript) {
    return NextResponse.json({ error: "No manuscript to edit yet" }, { status: 404 });
  }
  await repo.log(id, "manuscript-edit", `Manuscript edited by ${author.name}`, { primitive: "api" });
  return NextResponse.json({ manuscript });
}
