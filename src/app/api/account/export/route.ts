import { NextResponse, type NextRequest } from "next/server";
import { exportAccount } from "@/lib/account";
import { audit } from "@/lib/audit";
import { currentUser } from "@/lib/auth";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Everything Klarity holds about the signed-in person, as one JSON file. */
export async function GET(req: NextRequest) {
  const blocked = guard(req, "account:export", 5);
  if (blocked) return blocked;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await audit("account.exported", { accountId: user.id, actorId: user.id });
  const pieces = exportAccount(user);
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async pull(controller) {
      const { value, done } = await pieces.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
  });
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="klarity-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
