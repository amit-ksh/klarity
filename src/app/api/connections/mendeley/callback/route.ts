import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { currentUserId } from "@/lib/auth";
import { mendeleyToken } from "@/lib/reference-managers";
import { saveConnection } from "@/lib/reference-sync";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function GET(req: NextRequest) {
  const done = (result: "connected" | "failed") => {
    const res = NextResponse.redirect(`${SITE_URL}/settings?mendeley=${result}`);
    res.cookies.set("klarity_mendeley_state", "", { maxAge: 0, path: "/api/connections/mendeley" });
    return res;
  };
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const expected = req.cookies.get("klarity_mendeley_state")?.value ?? "";
  const state = req.nextUrl.searchParams.get("state") ?? "";
  const code = req.nextUrl.searchParams.get("code");
  if (!code || !expected || !same(expected, state)) return done("failed");
  try {
    const token = await mendeleyToken({
      grant_type: "authorization_code",
      code,
      redirect_uri: `${SITE_URL}/api/connections/mendeley/callback`,
    });
    await saveConnection(userId, "mendeley", "Mendeley account", token);
    return done("connected");
  } catch (e) {
    console.warn("[mendeley] sign-in failed:", (e as Error).message);
    return done("failed");
  }
}
