import { NextResponse, type NextRequest } from "next/server";
import * as repo from "@/lib/repo";
import { roleAtLeast } from "@/lib/schemas";
import { getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; annotationId: string }> },
) {
  const blocked = guard(req, "annotations:delete", 60);
  if (blocked) return blocked;
  const { id, annotationId } = await params;
  const access = await getProjectAccess(id, "commenter");
  if (access.response) return access.response;
  const annotation = (await repo.listAnnotations(id)).find((a) => a.id === annotationId);
  if (annotation && annotation.authorId !== access.userId && !roleAtLeast(access.role, "editor")) {
    return NextResponse.json({ error: "You can only delete your own annotations" }, { status: 403 });
  }
  const removed = await repo.deleteAnnotation(id, annotationId);
  if (!removed) return NextResponse.json({ error: "Annotation not found" }, { status: 404 });
  return NextResponse.json({ ok: true, id: annotationId });
}
