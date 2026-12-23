import { NextResponse, type NextRequest } from "next/server";
import { spendAi } from "@/lib/ai-allowance";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { getEntitlement } from "@/lib/billing";
import { writePaper } from "@/lib/runtime";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "paper:write", 5);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  const entitlement = await getEntitlement(access.billingId);
  if (entitlement.plan !== "pro") {
    return NextResponse.json(
      { error: "Full manuscript drafts are a Pro feature", code: "upgrade_required" },
      { status: 402 },
    );
  }
  const review = await repo.getReview(id);
  if (!review) {
    return NextResponse.json(
      { error: "Write the literature review before the full paper" },
      { status: 409 },
    );
  }

  const spent = await spendAi(access.billingId, "manuscript");
  if (spent) return spent;
  const runtime = await writePaper(id);
  return NextResponse.json({ ok: true, runtime });
}
