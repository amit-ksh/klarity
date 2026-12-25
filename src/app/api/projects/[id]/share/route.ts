import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { CreateShareInput, ShareLinkSchema, UpdateShareInput } from "@/lib/schemas";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getProjectAccess(id, "owner");
  if (access.response) return access.response;
  return NextResponse.json({ shareLinks: await repo.listShareLinks(id) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "share:create", 20);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "owner");
  if (access.response) return access.response;

  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const parsed = CreateShareInput.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid share link settings" }, { status: 400 });
  }

  const permission =
    parsed.data.permission ?? (parsed.data.allowComments ? "comment" : "read");
  const link = ShareLinkSchema.parse({
    token: randomBytes(18).toString("base64url"),
    projectId: id,
    permission,
    allowComments: permission !== "read",
    createdAt: new Date().toISOString(),
    expiresAt: parsed.data.expiresInDays
      ? new Date(Date.now() + parsed.data.expiresInDays * 86_400_000).toISOString()
      : null,
  });
  await repo.saveShareLink(link);
  await audit("share.created", { accountId: access.billingId, actorId: access.userId, projectId: id, detail: { permission } });
  const roleLabel =
    permission === "edit" ? "edit-access" : permission === "comment" ? "comment" : "read-only";
  await repo.log(id, "share", `Created a ${roleLabel} share link`, { level: "info" });
  return NextResponse.json({ shareLink: link }, { status: 201 });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "share:update", 60);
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
  const parsed = UpdateShareInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid share link update" }, { status: 400 });
  }
  const link = await repo.updateShareLink(id, parsed.data.token, {
    allowComments: parsed.data.allowComments,
    permission: parsed.data.permission,
  });
  if (!link) return NextResponse.json({ error: "Share link not found" }, { status: 404 });
  await audit("share.changed", { accountId: access.billingId, actorId: access.userId, projectId: id, detail: { permission: link.permission } });
  return NextResponse.json({ shareLink: link });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "share:delete", 60);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "owner");
  if (access.response) return access.response;

  const token = req.nextUrl.searchParams.get("token");
  if (!token) return NextResponse.json({ error: "Missing token" }, { status: 400 });
  const removed = await repo.deleteShareLink(id, token);
  if (!removed) return NextResponse.json({ error: "Share link not found" }, { status: 404 });
  await audit("share.revoked", { accountId: access.billingId, actorId: access.userId, projectId: id });
  await repo.log(id, "share", "Revoked a share link", { level: "info" });
  return NextResponse.json({ revoked: true });
}
