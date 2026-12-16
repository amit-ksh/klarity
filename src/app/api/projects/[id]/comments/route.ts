import { NextResponse, type NextRequest } from "next/server";
import { CommentInput, CommentSchema } from "@/lib/schemas";
import * as repo from "@/lib/repo";
import { getOwnedProject } from "@/lib/access";
import { currentUser } from "@/lib/auth";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getOwnedProject(id);
  if (access.response) return access.response;
  return NextResponse.json({ comments: await repo.listComments(id) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "comments:create", 60);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getOwnedProject(id);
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

  const user = await currentUser();
  const comment = CommentSchema.parse({
    id: repo.uid("c_"),
    projectId: id,
    target: parsed.data.target,
    targetId: parsed.data.target === "figure" ? parsed.data.targetId : null,
    authorName: user?.name || user?.email || "Owner",
    authorId: access.userId,
    body: parsed.data.body,
    createdAt: new Date().toISOString(),
  });
  await repo.saveComment(id, comment);
  return NextResponse.json({ comment }, { status: 201 });
}
