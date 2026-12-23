import { NextResponse, type NextRequest } from "next/server";
import { contentLimit } from "@/lib/content-limits";
import { CommentInput, CommentSchema } from "@/lib/schemas";
import { notifyComment } from "@/lib/notifications";
import * as repo from "@/lib/repo";
import { displayName, getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;
  return NextResponse.json({ comments: await repo.listComments(id) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "comments:create", 60);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "commenter");
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = CommentInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Write a comment first" }, { status: 400 });
  }
  if (parsed.data.target === "figure" && parsed.data.targetId) {
    const figure = await repo.getFigure(id, parsed.data.targetId);
    if (!figure) return NextResponse.json({ error: "Figure not found" }, { status: 404 });
  }

  const comments = parsed.data.parentId ? await repo.listComments(id) : [];
  const parent = comments.find((c) => c.id === parsed.data.parentId && !c.parentId) ?? null;
  if (parsed.data.parentId && !parent) {
    return NextResponse.json({ error: "That comment was deleted" }, { status: 404 });
  }
  // A reply is always about the same thing as the comment it answers.
  const { target, targetId } = parent ?? parsed.data;

  const full = await contentLimit(id, "comments");
  if (full) return full;
  const comment = CommentSchema.parse({
    id: repo.uid("c_"),
    projectId: id,
    target,
    targetId: target === "figure" ? targetId : null,
    parentId: parent?.id ?? null,
    quote: !parent && (target === "review" || target === "manuscript") ? parsed.data.quote : null,
    authorName: displayName(access.user),
    authorId: access.userId,
    body: parsed.data.body,
    mentions: await repo.validMentions(access.project, parsed.data.body, parsed.data.mentions),
    createdAt: new Date().toISOString(),
  });
  await repo.saveComment(id, comment);
  const thread = parent ? comments.filter((c) => c.id === parent.id || c.parentId === parent.id) : [];
  await notifyComment(access.project, comment, thread);
  return NextResponse.json({ comment }, { status: 201 });
}
