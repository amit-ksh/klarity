import { NextResponse, type NextRequest } from "next/server";
import { ScreeningDecisionSchema, ScreeningInput } from "@/lib/schemas";
import * as repo from "@/lib/repo";
import { getOwnedProject } from "@/lib/access";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getOwnedProject(id);
  if (access.response) return access.response;
  return NextResponse.json({ screening: await repo.listScreening(id) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "screening:save", 120);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getOwnedProject(id);
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = ScreeningInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid screening decision" }, { status: 400 });
  }
  const paper = await repo.getPaper(id, parsed.data.paperId);
  if (!paper) return NextResponse.json({ error: "Paper not found" }, { status: 404 });

  const decision = ScreeningDecisionSchema.parse({
    paperId: parsed.data.paperId,
    decision: parsed.data.decision,
    reason: parsed.data.reason,
    notes: parsed.data.notes,
    updatedAt: new Date().toISOString(),
  });
  await repo.saveScreening(id, decision);
  return NextResponse.json({ decision });
}
