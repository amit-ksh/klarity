import { NextResponse } from "next/server";
import { currentUserId } from "@/lib/auth";
import { getEntitlement } from "@/lib/billing";
import * as repo from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function GET() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [entitlement, customer] = await Promise.all([
    getEntitlement(userId),
    repo.getBillingCustomer(userId),
  ]);

  return NextResponse.json({
    configured: Boolean(process.env.PADDLE_API_KEY && process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN),
    plan: entitlement.plan,
    subscription: entitlement.subscription,
    limits: entitlement.limits,
    email: customer?.email ?? null,
  });
}
