import { NextResponse } from "next/server";
import { proPriceId } from "@/lib/paddle";

export const dynamic = "force-dynamic";

/** Which Paddle prices Pro stands for here. Public ids; the amounts come from Paddle itself. */
export function GET() {
  const month = proPriceId("month");
  const year = proPriceId("year");
  if (!month || !year) return NextResponse.json({ error: "Paddle prices are not configured" }, { status: 503 });
  return NextResponse.json({ month, year }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
