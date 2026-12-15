import { NextResponse, type NextRequest } from "next/server";
import * as repo from "@/lib/repo";
import { approveProject } from "@/lib/runtime";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "projects:approve", 10);
  if (blocked) return blocked;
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
