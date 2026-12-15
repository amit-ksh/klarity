import { NextResponse, type NextRequest } from "next/server";
import { paddleServer } from "@/lib/paddle";
import { processPaddleEvent } from "@/lib/paddle-webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const signature = req.headers.get("paddle-signature") ?? "";
  const rawBody = await req.text();
  const secret =
    process.env.PADDLE_WEBHOOK_SECRET ??
    process.env.PADDLE_NOTIFICATION_WEBHOOK_SECRET ??
    "";

  if (!signature || !rawBody || !secret) {
    return NextResponse.json({ error: "Missing signature or body" }, { status: 400 });
  }

  try {
    const event = await paddleServer().webhooks.unmarshal(rawBody, secret, signature);
    if (event) await processPaddleEvent(event);
    return NextResponse.json({ received: true });
  } catch (e) {
    console.error("[paddle] webhook failed:", (e as Error).message);
    return NextResponse.json({ error: "Webhook error" }, { status: 500 });
  }
}
