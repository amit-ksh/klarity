import { NextResponse } from "next/server";
import { listAudit } from "@/lib/audit";
import { currentUserId } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Security events for the signed-in account, newest first. */
export async function GET() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ activity: await listAudit(userId) });
}
