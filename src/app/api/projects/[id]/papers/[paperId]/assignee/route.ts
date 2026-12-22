import { NextResponse, type NextRequest } from "next/server";
import { displayName, getProjectAccess } from "@/lib/access";
import { notify } from "@/lib/notifications";
import * as repo from "@/lib/repo";
import { AssignPaperInput } from "@/lib/schemas";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; paperId: string }> },
) {
  const blocked = guard(req, "papers:assign", 120);
  if (blocked) return blocked;
  const { id, paperId } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = AssignPaperInput.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Choose a team member" }, { status: 400 });
  const paper = await repo.getPaper(id, paperId);
  if (!paper) {
    return NextResponse.json({ error: "Paper not found" }, { status: 404 });
  }

  const { userId } = parsed.data;
  if (userId && userId !== access.project.ownerId && !(await repo.getMember(id, userId))) {
    return NextResponse.json({ error: "That person isn't on this project" }, { status: 400 });
  }
  const assignment = userId
    ? { userId, assignedBy: displayName(access.user), assignedAt: new Date().toISOString() }
    : null;
  await repo.assignPaper(id, paperId, assignment);
  await notify([userId], {
    project: access.project,
    kind: "assigned",
    actorId: access.userId,
    text: `${displayName(access.user)} assigned you a paper`,
    detail: paper.title,
    tab: "library",
  });
  return NextResponse.json({ assignment: assignment && { paperId, ...assignment } });
}
