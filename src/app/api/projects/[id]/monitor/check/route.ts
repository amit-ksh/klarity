import { NextResponse, type NextRequest } from "next/server";
import { spendAi } from "@/lib/ai-allowance";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { getEntitlement } from "@/lib/billing";
import { checkMonitor } from "@/lib/runtime";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "monitor:check", 10);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  const entitlement = await getEntitlement(access.billingId);
  if (entitlement.plan !== "pro") {
    return NextResponse.json(
      { error: "The research monitor is a Pro feature", code: "upgrade_required" },
      { status: 402 },
    );
  }
  const spent = await spendAi(access.billingId, "monitor");
  if (spent) return spent;
  const runtime = await checkMonitor(id);
  const monitor = await repo.getMonitor(id);
  return NextResponse.json({ ok: true, runtime, monitor });
}
