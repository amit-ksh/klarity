import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { displayName } from "@/lib/access";
import { currentUser } from "@/lib/auth";
import * as repo from "@/lib/repo";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

const GONE = "This invite is no longer valid. Ask the project owner for a new one.";

type Params = { params: Promise<{ token: string }> };

/** What the invite offers, shown before accepting. */
export async function GET(req: NextRequest, { params }: Params) {
  const blocked = guard(req, "invites:read", 30);
  if (blocked) return blocked;
  if (!(await currentUser())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { token } = await params;
  const invite = await repo.getInvite(token);
  const project = invite && (await repo.getProject(invite.projectId));
  if (!invite || !project) return NextResponse.json({ error: GONE }, { status: 404 });
  return NextResponse.json({
    invite: {
      projectTitle: project.title,
      role: invite.role,
      invitedBy: invite.invitedBy,
      expiresAt: invite.expiresAt,
    },
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  const blocked = guard(req, "invites:accept", 10);
  if (blocked) return blocked;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { token } = await params;

  const invite = await repo.getInvite(token);
  const project = invite && (await repo.getProject(invite.projectId));
  if (!invite || !project) return NextResponse.json({ error: GONE }, { status: 404 });
  // Someone already on the project shouldn't use up a link meant for another person.
  if (project.ownerId === user.id || (await repo.getMember(project.id, user.id))) {
    return NextResponse.json({ projectId: project.id, alreadyMember: true });
  }
  if (!(await repo.takeInvite(token))) return NextResponse.json({ error: GONE }, { status: 404 });

  await repo.saveMember(project.id, {
    userId: user.id,
    name: displayName(user),
    email: user.email ?? null,
    role: invite.role,
    addedAt: new Date().toISOString(),
  });
  await audit("member.joined", {
    accountId: project.ownerId ?? user.id,
    actorId: user.id,
    projectId: project.id,
    detail: { role: invite.role },
  });
  await repo.log(project.id, "team", `${displayName(user)} joined as ${invite.role}`, {
    primitive: "api",
    level: "success",
  });
  return NextResponse.json({ projectId: project.id }, { status: 201 });
}
