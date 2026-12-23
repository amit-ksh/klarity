import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { displayName, getProjectAccess } from "@/lib/access";
import * as repo from "@/lib/repo";
import { CreateInviteInput, type ProjectInvite } from "@/lib/schemas";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const INVITE_TTL_MS = 14 * 86_400_000;
const MAX_TEAM = 20;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getProjectAccess(id, "owner");
  if (access.response) return access.response;
  return NextResponse.json({ invites: await repo.listInvites(id) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "invites:create", 20);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "owner");
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = CreateInviteInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose viewer, commenter or editor" }, { status: 400 });
  }

  const [members, invites] = await Promise.all([repo.listMembers(access.project), repo.listInvites(id)]);
  if (members.length + invites.length >= MAX_TEAM) {
    return NextResponse.json(
      { error: `A project can have up to ${MAX_TEAM} people, counting open invites.` },
      { status: 409 },
    );
  }

  const now = Date.now();
  // Store the owner's name now, so teammates see who they work with.
  await repo.saveMember(id, {
    userId: access.userId,
    name: displayName(access.user),
    email: access.user.email ?? null,
    role: "owner",
    addedAt: access.project.createdAt,
  });
  const invite: ProjectInvite = {
    token: randomBytes(24).toString("base64url"),
    projectId: id,
    role: parsed.data.role,
    label: parsed.data.label,
    invitedBy: displayName(access.user),
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + INVITE_TTL_MS).toISOString(),
  };
  await repo.saveInvite(invite);
  await audit("invite.created", { accountId: access.billingId, actorId: access.userId, projectId: id, detail: { role: invite.role } });
  await repo.log(id, "team", `Created an invite (${invite.role})`, { primitive: "api" });
  return NextResponse.json({ invite }, { status: 201 });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "invites:delete", 60);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "owner");
  if (access.response) return access.response;
  const token = req.nextUrl.searchParams.get("token");
  if (!token) return NextResponse.json({ error: "Missing token" }, { status: 400 });
  if (!(await repo.deleteInvite(id, token))) {
    return NextResponse.json({ error: "Invite not found" }, { status: 404 });
  }
  await audit("invite.revoked", { accountId: access.billingId, actorId: access.userId, projectId: id });
  return NextResponse.json({ revoked: true });
}
