import { NextResponse, type NextRequest } from "next/server";
import { contentLimit } from "@/lib/content-limits";
import { CommentSchema, GuestCommentInput } from "@/lib/schemas";
import { notifyComment } from "@/lib/notifications";
import * as repo from "@/lib/repo";
import { guestLimit, stripAuthorId } from "@/lib/share";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Open pages ask every half minute, so read only the comments.
  const link = await repo.getShareLink(token);
  if (!link || !(await repo.getProject(link.projectId))) {
    return NextResponse.json({ error: "Share link not found" }, { status: 404 });
  }
  return NextResponse.json({ comments: (await repo.listComments(link.projectId)).map(stripAuthorId) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const blocked = guard(req, "share:comment", 10, 60_000);
  if (blocked) return blocked;
  const { token } = await params;

  const link = await repo.getShareLink(token);
  if (!link) return NextResponse.json({ error: "Share link not found" }, { status: 404 });
  if (link.permission === "read" || !link.allowComments) {
    return NextResponse.json({ error: "This link is read-only" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = GuestCommentInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Add your name and a comment" }, { status: 400 });
  }
  if (parsed.data.target === "figure" && parsed.data.targetId) {
    const figure = await repo.getFigure(link.projectId, parsed.data.targetId);
    if (!figure) return NextResponse.json({ error: "Figure not found" }, { status: 404 });
  }

  const comments = parsed.data.parentId ? await repo.listComments(link.projectId) : [];
  const parent = comments.find((c) => c.id === parsed.data.parentId && !c.parentId) ?? null;
  if (parsed.data.parentId && !parent) {
    return NextResponse.json({ error: "That comment was deleted" }, { status: 404 });
  }
  const limited = await guestLimit(token, "comments");
  if (limited) return limited;
  // A reply is always about the same thing as the comment it answers.
  const { target, targetId } = parent ?? parsed.data;

  const full = await contentLimit(link.projectId, "comments");
  if (full) return full;
  const comment = CommentSchema.parse({
    id: repo.uid("c_"),
    projectId: link.projectId,
    target,
    targetId: target === "figure" ? targetId : null,
    parentId: parent?.id ?? null,
    authorName: parsed.data.authorName,
    authorId: null,
    body: parsed.data.body,
    quote: !parent && (target === "review" || target === "manuscript") ? parsed.data.quote : null,
    createdAt: new Date().toISOString(),
  });
  await repo.saveComment(link.projectId, comment);
  const project = await repo.getProject(link.projectId);
  if (project) {
    const thread = parent ? comments.filter((c) => c.id === parent.id || c.parentId === parent.id) : [];
    // Guests type their own name, so say that it is a guest.
    await notifyComment(project, { ...comment, authorName: `${comment.authorName} (guest)` }, thread);
  }
  return NextResponse.json({ comment: stripAuthorId(comment) }, { status: 201 });
}
