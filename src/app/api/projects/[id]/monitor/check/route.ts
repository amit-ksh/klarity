import { NextResponse, type NextRequest } from "next/server";
import * as repo from "@/lib/repo";
import { checkMonitor } from "@/lib/runtime";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "monitor:check", 10);
  if (blocked) return blocked;
  const { id } = await params;
  const project = await repo.getProject(id);
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  const runtime = await checkMonitor(id);
  const monitor = await repo.getMonitor(id);
  return NextResponse.json({ ok: true, runtime, monitor });
}
