import { NextResponse, type NextRequest } from "next/server";
import { spendAi } from "@/lib/ai-allowance";
import { getProjectAccess } from "@/lib/access";
import { approveProject } from "@/lib/runtime";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "projects:approve", 10);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  const { project } = access;
  if (!["awaiting-approval", "ready"].includes(project.status)) {
    return NextResponse.json(
      { error: `Library is not ready to approve (status: ${project.status})` },
      { status: 409 },
    );
  }
  // The first approval is part of starting the project. Writing it all again is extra.
  if (project.status === "ready") {
    const spent = await spendAi(access.billingId, "review");
    if (spent) return spent;
  }
  const runtime = await approveProject(id);
  return NextResponse.json({ ok: true, runtime });
}
