import { NextResponse } from "next/server";
import { storageKind } from "@/lib/store";
import { projectLimits } from "@/lib/limits";
import { runtimeMode } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    ok: true,
    storage: storageKind,
    llm: Boolean(process.env.LLM_API_KEY),
    runtime: runtimeMode(),
    fixtures: process.env.KLARITY_FIXTURES === "1",
    inngest: runtimeMode() === "inngest" ? "configured" : "inline",
    limits: projectLimits(),
  });
}
