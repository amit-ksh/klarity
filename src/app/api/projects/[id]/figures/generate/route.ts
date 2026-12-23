import { NextResponse, type NextRequest } from "next/server";
import { spendAi } from "@/lib/ai-allowance";
import { z } from "zod";
import { FigureInputError, generateFigure } from "@/lib/figures-ai";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GenerateFigureInput = z.object({
  kind: z.enum(["diagram", "molecule", "chart", "table"]),
  input: z.string().trim().max(12_000).default(""),
  instruction: z.string().trim().max(1000).optional(),
  existing: z.string().max(20_000).optional(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "figures:generate", 20);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = GenerateFigureInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid figure request" }, { status: 400 });
  }

  const spent = await spendAi(access.billingId, "figure");
  if (spent) return spent;

  try {
    const dataset = parsed.data.kind === "chart" ? await repo.getDataset(id) : null;
    const result = await generateFigure({ ...parsed.data, dataset });
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof FigureInputError) {
      return NextResponse.json({ error: e.message }, { status: 422 });
    }
    console.error("[figures/generate] failed:", (e as Error).message);
    return NextResponse.json(
      { error: "Could not create the figure right now. Try again in a moment." },
      { status: 502 },
    );
  }
}
