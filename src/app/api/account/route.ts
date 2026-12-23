import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AccountError, deleteAccount } from "@/lib/account";
import { currentUser } from "@/lib/auth";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DeleteInput = z.object({ confirm: z.literal("delete my account") });

export async function DELETE(req: NextRequest) {
  const blocked = guard(req, "account:delete", 5);
  if (blocked) return blocked;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = DeleteInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Type “delete my account” to confirm" }, { status: 400 });
  try {
    await deleteAccount(user);
    return NextResponse.json({ deleted: true });
  } catch (e) {
    if (e instanceof AccountError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
