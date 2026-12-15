import { NextResponse, type NextRequest } from "next/server";
import * as repo from "@/lib/repo";
import { projectDeleted } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const bundle = await repo.getBundle(id);
  if (!bundle) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  return NextResponse.json(bundle);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await repo.getProject(id);
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  await repo.deleteProject(id);
  await projectDeleted(id);
  return NextResponse.json({ ok: true, id });
}
