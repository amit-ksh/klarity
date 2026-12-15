import { NextResponse, type NextRequest } from "next/server";
import * as repo from "@/lib/repo";
import { approveProject } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await repo.getProject(id);
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  if (!["awaiting-approval", "ready"].includes(project.status)) {
    return NextResponse.json(
      { error: `Library is not ready to approve (status: ${project.status})` },
      { status: 409 },
    );
  }
  const runtime = await approveProject(id);
  return NextResponse.json({ ok: true, runtime });
}
