import { NextResponse, type NextRequest } from "next/server";
import { spendAi } from "@/lib/ai-allowance";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { reanalyzePaper } from "@/lib/runtime";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

/** Analyse a paper again, ignoring any cached result. */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; paperId: string }> },
) {
  const blocked = guard(req, "papers:reanalyze", 10);
  if (blocked) return blocked;
  const { id, paperId } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  const paper = await repo.getPaper(id, paperId);
  if (!paper) return NextResponse.json({ error: "Paper not found" }, { status: 404 });

  const spent = await spendAi(access.billingId, "paper");
  if (spent) return spent;

  const runtime = await reanalyzePaper(id, paperId, true);
  return NextResponse.json({ ok: true, runtime }, { status: 202 });
}
