import { NextResponse, type NextRequest } from "next/server";
import { clerkClient } from "@clerk/nextjs/server";
import { z } from "zod";
import { authBypass, currentUserId } from "@/lib/auth";
import { paddleServer, proPriceId } from "@/lib/paddle";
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

  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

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
  const priceId = proPriceId(parsed.data.interval);
  if (!priceId) {
    return NextResponse.json({ error: "Paddle price is not configured" }, { status: 503 });
  }

  let email = "demo@klarity.local";
  let name = "Klarity Demo";
  if (!authBypass()) {
    const client = await clerkClient();
    const user = await client.users.getUser(userId);
    email =
      user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress ??
      user.emailAddresses[0]?.emailAddress ??
      "";
    name = [user.firstName, user.lastName].filter(Boolean).join(" ") || "Klarity researcher";
    if (!email) {
      return NextResponse.json({ error: "Your account has no email address" }, { status: 400 });
    }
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
