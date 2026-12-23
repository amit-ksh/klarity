import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { Paddle } from "@paddle/paddle-node-sdk";
import { authBypass, currentUser, type AuthUser } from "@/lib/auth";
import { paddleServer, proPriceId } from "@/lib/paddle";
import { getEntitlement } from "@/lib/billing";
import * as repo from "@/lib/repo";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CheckoutInput = z.object({
  interval: z.enum(["month", "year"]).default("month"),
});

/**
 * The Paddle customer for this person. Paddle allows one per address and keeps it when an
 * account here is deleted, so someone who signs up again already has one. It comes with their
 * invoices, so it is only handed over when the address is confirmed.
 */
async function paddleCustomer(paddle: Paddle, account: AuthUser, { email, name }: { email: string; name: string }) {
  try {
    return (await paddle.customers.create({ email, name, customData: { accountId: account.id } })).id;
  } catch (e) {
    if ((e as { code?: string }).code !== "customer_already_exists") throw e;
    if (!account.emailVerified && !authBypass()) return null;
    const [existing] = await paddle.customers.list({ email: [email] }).next();
    if (!existing) throw e;
    return existing.id;
  }
}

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
      const customerId = await paddleCustomer(paddle, account, { email, name });
      if (!customerId) {
        return NextResponse.json({ error: "Confirm your email address first, then try again." }, { status: 403 });
      }
      const at = new Date().toISOString();
      customer = {
        accountId: userId,
        customerId,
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
