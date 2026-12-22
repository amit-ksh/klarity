import { NextResponse, type NextRequest } from "next/server";
import * as repo from "@/lib/repo";
import { roleAtLeast } from "@/lib/schemas";
import { getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; commentId: string }> },
) {
  const blocked = guard(req, "comments:delete", 60);
  if (blocked) return blocked;
  const { id, commentId } = await params;
  const access = await getProjectAccess(id, "commenter");
  if (access.response) return access.response;
  const comment = (await repo.listComments(id)).find((c) => c.id === commentId);
  if (comment && comment.authorId !== access.userId && !roleAtLeast(access.role, "editor")) {
    return NextResponse.json({ error: "You can only delete your own comments" }, { status: 403 });
  }
  const removed = await repo.deleteComment(id, commentId);
  if (!removed) return NextResponse.json({ error: "Comment not found" }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
