import { NextResponse, type NextRequest } from "next/server";
import * as repo from "@/lib/repo";
import { checkMonitor } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await repo.getProject(id);
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  const runtime = await checkMonitor(id);
  const monitor = await repo.getMonitor(id);
  return NextResponse.json({ ok: true, runtime, monitor });
}
