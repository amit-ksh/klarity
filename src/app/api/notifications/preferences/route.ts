import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { emailEnabled } from "@/lib/email";
import { getPrefs, savePrefs } from "@/lib/notifications";
import { runtimeMode } from "@/lib/runtime";
import { NotifyPrefsSchema } from "@/lib/schemas";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({
    prefs: await getPrefs(user.id),
    email: { enabled: emailEnabled(), address: user.email ?? null, verified: Boolean(user.emailVerified) },
    // The digest runs on a schedule, which only the Inngest runtime has.
    digest: runtimeMode() === "inngest",
  });
}

export async function PUT(req: NextRequest) {
  const blocked = guard(req, "notifications:preferences", 30);
  if (blocked) return blocked;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = NotifyPrefsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid preferences" }, { status: 400 });
  await savePrefs(user.id, parsed.data);
  return NextResponse.json({ prefs: parsed.data });
}
