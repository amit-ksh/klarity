import { NextResponse, type NextRequest } from "next/server";
import { notify } from "@/lib/notifications";
import * as repo from "@/lib/repo";
import { roleAtLeast, UpdateCommentInput } from "@/lib/schemas";
import { displayName, getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; commentId: string }> },
) {
  const blocked = guard(req, "comments:update", 60);
  if (blocked) return blocked;
  const { id, commentId } = await params;
  const access = await getProjectAccess(id, "commenter");
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = UpdateCommentInput.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Write a comment first" }, { status: 400 });

  const comment = (await repo.listComments(id)).find((c) => c.id === commentId);
  if (!comment) return NextResponse.json({ error: "Comment not found" }, { status: 404 });
  const own = comment.authorId === access.userId;
  const at = new Date().toISOString();

  if ("body" in parsed.data) {
    // Nobody, the owner included, can put words in someone else's mouth.
    if (!own) return NextResponse.json({ error: "You can only edit your own comments" }, { status: 403 });
    const mentions = await repo.validMentions(access.project, parsed.data.body, parsed.data.mentions);
    const next = { ...comment, body: parsed.data.body, mentions, editedAt: at };
    await repo.saveComment(id, next);
    // Only people the edit added; the others were told the first time.
    await notify(mentions.filter((m) => !comment.mentions.includes(m)), {
      project: access.project,
      kind: "mention",
      actorId: access.userId,
      text: `${comment.authorName} mentioned you`,
      detail: next.body,
      tab: "share",
    });
    return NextResponse.json({ comment: next });
  }

  if (comment.parentId) {
    return NextResponse.json({ error: "Resolve the first comment in the thread" }, { status: 400 });
  }
  if (!own && !roleAtLeast(access.role, "editor")) {
    return NextResponse.json({ error: "Only the author or an editor can resolve this" }, { status: 403 });
  }
  const { resolved } = parsed.data;
  const next = {
    ...comment,
    resolvedAt: resolved ? at : null,
    resolvedBy: resolved ? displayName(access.user) : null,
  };
  await repo.saveComment(id, next);
  return NextResponse.json({ comment: next });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; commentId: string }> },
) {
  const blocked = guard(req, "comments:delete", 60);
  if (blocked) return blocked;
  const { id, commentId } = await params;
  const access = await getProjectAccess(id, "commenter");
  if (access.response) return access.response;
  const comments = await repo.listComments(id);
  const comment = comments.find((c) => c.id === commentId);
  if (comment && !roleAtLeast(access.role, "editor")) {
    if (comment.authorId !== access.userId) {
      return NextResponse.json({ error: "You can only delete your own comments" }, { status: 403 });
    }
    // Deleting a comment removes its thread, which may hold other people's replies.
    if (comments.some((c) => c.parentId === commentId && c.authorId !== access.userId)) {
      return NextResponse.json({ error: "Others have replied. Resolve it instead." }, { status: 409 });
    }
  }
  const removed = await repo.deleteComment(id, commentId);
  if (!removed) return NextResponse.json({ error: "Comment not found" }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
