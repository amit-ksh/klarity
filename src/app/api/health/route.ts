import { NextResponse } from "next/server";
import { storageKind } from "@/lib/store";

export function GET() {
  return NextResponse.json({
    ok: true,
    storage: storageKind,
    llm: Boolean(process.env.LLM_API_KEY),
    inngest: Boolean(process.env.INNGEST_DEV || process.env.INNGEST_EVENT_KEY),
  });
}
