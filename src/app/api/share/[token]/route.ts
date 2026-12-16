import { NextResponse, type NextRequest } from "next/server";
import { getSharedProject } from "@/lib/share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const project = await getSharedProject(token);
  if (!project) return NextResponse.json({ error: "Share link not found" }, { status: 404 });
  return NextResponse.json(
    { project },
    { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
  );
}
