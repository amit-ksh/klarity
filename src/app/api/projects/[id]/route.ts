import { NextResponse, type NextRequest } from "next/server";
import { getOwnedProject } from "@/lib/access";
import * as repo from "@/lib/repo";
import { projectDeleted } from "@/lib/runtime";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getOwnedProject(id);
  if (access.response) return access.response;
  const bundle = await repo.getBundle(id);
  if (!bundle) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  return NextResponse.json(bundle);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "projects:delete", 10);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getOwnedProject(id);
  if (access.response) return access.response;
  await repo.deleteProject(id);
  await projectDeleted(id);
  return NextResponse.json({ ok: true, id });
}
