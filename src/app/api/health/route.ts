import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { authBypass } from "@/lib/auth";
import { storageKind } from "@/lib/store";
import { projectLimits } from "@/lib/limits";
import { runtimeMode } from "@/lib/runtime";

export const dynamic = "force-dynamic";

/** Local test servers show how they are set up. A deployment does so only for HEALTH_KEY. */
function maySeeDetails(req: NextRequest) {
  if (authBypass()) return true;
  const key = process.env.HEALTH_KEY ?? "";
  const given = req.headers.get("x-health-key") ?? "";
  return key.length >= 16 && given.length === key.length && timingSafeEqual(Buffer.from(given), Buffer.from(key));
}

export function GET(req: NextRequest) {
  if (!maySeeDetails(req)) return NextResponse.json({ ok: true });
  return NextResponse.json({
    ok: true,
    storage: storageKind,
    files: process.env.KLARITY_BUCKET ? "s3" : storageKind,
    llm: Boolean(process.env.LLM_API_KEY),
    auth: Boolean(process.env.AMPLIFY_BACKEND_URL && process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY),
    billing: Boolean(process.env.PADDLE_API_KEY && process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN),
    runtime: runtimeMode(),
    fixtures: process.env.KLARITY_FIXTURES === "1",
    inngest: runtimeMode() === "inngest" ? "configured" : "inline",
    limits: projectLimits(),
  });
}
