import { NextResponse, type NextRequest } from "next/server";
import { spendAi } from "@/lib/ai-allowance";
import { z } from "zod";
import { getProjectAccess } from "@/lib/access";
import * as repo from "@/lib/repo";
import { guard } from "@/lib/security";
import { answerForBundle } from "@/lib/ask";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AskInput = z.object({
  question: z.string().trim().min(2).max(1000),
  context: z.string().trim().max(4000).optional(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "mascot:ask", 20);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = AskInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Ask a question about this project" }, { status: 400 });
  }

  const spent = await spendAi(access.userId, "ask");
  if (spent) return spent;

  const bundle = await repo.getBundle(id);
  if (!bundle) return NextResponse.json({ error: "Project not found" }, { status: 404 });

  const result = await answerForBundle(bundle, parsed.data.question, parsed.data.context);
  return NextResponse.json(result);
}
