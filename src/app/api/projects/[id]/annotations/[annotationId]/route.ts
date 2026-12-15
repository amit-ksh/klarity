import { NextResponse, type NextRequest } from "next/server";
import * as repo from "@/lib/repo";
import { getOwnedProject } from "@/lib/access";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; annotationId: string }> },
) {
  const blocked = guard(req, "annotations:delete", 60);
  if (blocked) return blocked;
  const { id, annotationId } = await params;
  const access = await getOwnedProject(id);
  if (access.response) return access.response;
  const removed = await repo.deleteAnnotation(id, annotationId);
  if (!removed) return NextResponse.json({ error: "Annotation not found" }, { status: 404 });
  return NextResponse.json({ ok: true, id: annotationId });
}
