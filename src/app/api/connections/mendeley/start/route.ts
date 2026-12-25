import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { currentUserId } from "@/lib/auth";
import { mendeleyAuthorizeUrl, mendeleyConfigured } from "@/lib/reference-managers";
import { canStoreSecrets } from "@/lib/secrets";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

/** Send the person to Mendeley to sign in. The cookie proves that the answer belongs to this request. */
export async function GET() {
  if (!(await currentUserId())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!mendeleyConfigured() || !canStoreSecrets()) {
    return NextResponse.json({ error: "Mendeley isn't set up on this deployment" }, { status: 503 });
  }
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(mendeleyAuthorizeUrl(`${SITE_URL}/api/connections/mendeley/callback`, state));
  res.cookies.set("klarity_mendeley_state", state, {
    httpOnly: true,
    secure: SITE_URL.startsWith("https:"),
    sameSite: "lax",
    maxAge: 600,
    path: "/api/connections/mendeley",
  });
  return res;
}
