import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentUser } from "@/lib/auth";
import { listNotifications, markRead, rememberContact } from "@/lib/notifications";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const [notifications] = await Promise.all([listNotifications(user.id), rememberContact(user)]);
  return NextResponse.json({ notifications });
}

const ReadInput = z.object({ ids: z.union([z.literal("all"), z.array(z.string().max(80)).max(200)]) });

/** Mark as read. */
export async function PATCH(req: NextRequest) {
  const blocked = guard(req, "notifications:read", 120);
  if (blocked) return blocked;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = ReadInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Send ids, or \"all\"" }, { status: 400 });
  await markRead(user.id, parsed.data.ids);
  return NextResponse.json({ ok: true });
}
