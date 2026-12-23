import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { authBypass, currentUser } from "@/lib/auth";
import { paddleServer, proPriceId } from "@/lib/paddle";
import { getEntitlement } from "@/lib/billing";
import * as repo from "@/lib/repo";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CheckoutInput = z.object({
  interval: z.enum(["month", "year"]).default("month"),
});

export async function POST(req: NextRequest) {
  const blocked = guard(req, "billing:checkout", 10);
  if (blocked) return blocked;

  const account = await currentUser();
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = account.id;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = CheckoutInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "interval must be month or year" }, { status: 400 });
  }
  // A second subscription would charge them twice for the same thing.
  if ((await repo.listSubscriptions(userId)).length && (await getEntitlement(userId)).plan === "pro") {
    return NextResponse.json({ error: "You already have Pro. You can manage it in Settings." }, { status: 409 });
  }
  const priceId = proPriceId(parsed.data.interval);
  if (!priceId) {
    return NextResponse.json({ error: "Paddle price is not configured" }, { status: 503 });
  }

  const email = authBypass() ? "demo@klarity.local" : (account.email ?? "");
  const name = authBypass() ? "Klarity Demo" : account.name || "Klarity researcher";
  if (!email) {
    return NextResponse.json({ error: "Your account has no email address" }, { status: 400 });
  }

  try {
    const paddle = paddleServer();
    let customer = await repo.getBillingCustomer(userId);
    if (!customer) {
      const created = await paddle.customers.create({
        email,
        name,
        customData: { accountId: userId },
      });
      const at = new Date().toISOString();
      customer = {
        accountId: userId,
        customerId: created.id,
        email,
        createdAt: at,
        updatedAt: at,
      };
      await repo.saveBillingCustomer(customer);
    }

    const transaction = await paddle.transactions.create({
      items: [{ priceId, quantity: 1 }],
      customerId: customer.customerId,
      customData: { accountId: userId },
    });

    return NextResponse.json({ transactionId: transaction.id });
  } catch (e) {
    console.error("[paddle] checkout failed:", (e as Error).message);
    return NextResponse.json({ error: "Could not start checkout" }, { status: 502 });
  }
}
