import { NextResponse, type NextRequest } from "next/server";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; paperId: string }> },
) {
  const { id, paperId } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;
  const paper = await repo.getPaper(id, paperId);
  if (!paper) return NextResponse.json({ error: "Paper not found" }, { status: 404 });
  const pages = await repo.getFullText(id, paperId);
  if (!pages) {
    return NextResponse.json({ error: "No full text uploaded for this paper" }, { status: 404 });
  }
  return NextResponse.json({ paperId, title: paper.title, pages });
}
