import { NextResponse } from "next/server";
import { storageKind } from "@/lib/store";
import { projectLimits } from "@/lib/limits";
import { runtimeMode } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export function GET() {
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
