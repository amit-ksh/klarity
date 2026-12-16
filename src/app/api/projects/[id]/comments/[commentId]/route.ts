import { NextResponse, type NextRequest } from "next/server";
import * as repo from "@/lib/repo";
import { getOwnedProject } from "@/lib/access";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; commentId: string }> },
) {
  const blocked = guard(req, "comments:delete", 60);
  if (blocked) return blocked;
  const { id, commentId } = await params;
  const access = await getOwnedProject(id);
  if (access.response) return access.response;
  const removed = await repo.deleteComment(id, commentId);
  if (!removed) return NextResponse.json({ error: "Comment not found" }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
