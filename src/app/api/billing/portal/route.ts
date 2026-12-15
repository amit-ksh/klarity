import { NextResponse, type NextRequest } from "next/server";
import { currentUserId } from "@/lib/auth";
import { paddleServer } from "@/lib/paddle";
import * as repo from "@/lib/repo";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const blocked = guard(req, "billing:portal", 10);
  if (blocked) return blocked;

  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const customer = await repo.getBillingCustomer(userId);
  if (!customer) {
    return NextResponse.json({ error: "No billing account yet" }, { status: 404 });
  }

  try {
    // The general portal overview covers all of the customer's subscriptions.
    // Omitting subscription IDs also keeps the call independent of webhook lag.
    const session = await paddleServer().customerPortalSessions.create(customer.customerId);
    return NextResponse.json({ url: session.urls.general.overview });
  } catch (e) {
    // The API key may not have customer-portal-session scope yet. Fall back to
    // Paddle's subscription management URLs (cancel / update payment method).
    const subscriptions = await repo.listSubscriptions(userId);
    const stored =
      subscriptions.find((s) => s.managementUrl)?.managementUrl ??
      subscriptions.find((s) => s.cancelUrl)?.cancelUrl;
    if (stored) return NextResponse.json({ url: stored });

    for (const subscription of subscriptions) {
      try {
        const paddleSub = await paddleServer().subscriptions.get(subscription.id);
        const url =
          paddleSub.managementUrls?.updatePaymentMethod ?? paddleSub.managementUrls?.cancel;
        if (url) return NextResponse.json({ url });
      } catch {
        // try the next subscription
      }
    }

    console.error("[paddle] portal failed:", (e as Error).message);
    return NextResponse.json({ error: "Could not open the billing portal" }, { status: 502 });
  }
}
