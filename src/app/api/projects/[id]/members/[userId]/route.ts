import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { displayName, getProjectAccess } from "@/lib/access";
import * as repo from "@/lib/repo";
import { UpdateMemberInput } from "@/lib/schemas";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; userId: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const blocked = guard(req, "members:update", 60);
  if (blocked) return blocked;
  const { id, userId } = await params;
  const access = await getProjectAccess(id, "owner");
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = UpdateMemberInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose viewer, commenter or editor" }, { status: 400 });
  }
  const member = await repo.setMemberRole(id, userId, parsed.data.role);
  if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  await audit("member.role", { accountId: access.billingId, actorId: access.userId, projectId: id, detail: { member: userId, role: member.role } });
  await repo.log(id, "team", `Changed ${member.name} to ${member.role}`, { primitive: "api" });
  return NextResponse.json({ member });
}

/** The owner removes anyone but themselves; everyone else can only remove themselves. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const blocked = guard(req, "members:delete", 60);
  if (blocked) return blocked;
  const { id, userId } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;
  const self = userId === access.userId;
  if (!self && access.role !== "owner") {
    return NextResponse.json({ error: "Only the owner can remove other people" }, { status: 403 });
  }
  if (userId === access.project.ownerId) {
    return NextResponse.json({ error: "The owner can't leave their own project" }, { status: 400 });
  }
  const member = await repo.getMember(id, userId);
  if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  await repo.removeMember(id, userId);
  await audit("member.removed", { accountId: access.billingId, actorId: access.userId, projectId: id, detail: { member: userId } });
  await repo.log(
    id,
    "team",
    self ? `${member.name} left the project` : `${displayName(access.user)} removed ${member.name}`,
    { primitive: "api" },
  );
  return NextResponse.json({ removed: true });
}
