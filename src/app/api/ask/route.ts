import { NextResponse, type NextRequest } from "next/server";
import { spendAi } from "@/lib/ai-allowance";
import { z } from "zod";
import { currentUserId } from "@/lib/auth";
import { guard } from "@/lib/security";
import { askAllProjects } from "@/lib/ask-all";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AskInput = z.object({
  question: z.string().trim().min(1).max(1000),
  context: z.string().trim().max(4000).optional(),
});

/** Answers from every project the person can open, with a link to each source. */
export async function POST(req: NextRequest) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const blocked = guard(req, "mascot:ask", 20);
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = AskInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Ask a question" }, { status: 400 });
  }

  const spent = await spendAi(userId, "ask");
  if (spent) return spent;

  const result = await askAllProjects(userId, parsed.data.question, parsed.data.context);
  if (!result) {
    return NextResponse.json(
      { error: "You have no projects yet — create one first." },
      { status: 404 },
    );
  }
  return NextResponse.json(result);
}
