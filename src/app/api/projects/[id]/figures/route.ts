import { NextResponse, type NextRequest } from "next/server";
import { contentLimit } from "@/lib/content-limits";
import { ChartSpecSchema, CreateFigureInput, FigureSchema, TableSpecSchema } from "@/lib/schemas";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;
  return NextResponse.json({ figures: await repo.listFigures(id) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "figures:create", 30);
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
  const parsed = CreateFigureInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid figure",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 },
    );
  }

  let source = parsed.data.source.trim();
  if (parsed.data.kind === "molecule" && source.length > 500) {
    return NextResponse.json({ error: "SMILES string is too long" }, { status: 400 });
  }
  if (parsed.data.kind === "chart") {
    let spec: unknown;
    try {
      spec = JSON.parse(source);
    } catch {
      return NextResponse.json({ error: "Chart spec must be valid JSON" }, { status: 400 });
    }
    const chart = ChartSpecSchema.safeParse(spec);
    if (!chart.success) {
      return NextResponse.json(
        { error: "Chart spec needs type (bar|line|scatter), x and y columns" },
        { status: 400 },
      );
    }
    source = JSON.stringify(chart.data);
  }
  if (parsed.data.kind === "table") {
    let spec: unknown;
    try {
      spec = JSON.parse(source);
    } catch {
      return NextResponse.json({ error: "Table spec must be valid JSON" }, { status: 400 });
    }
    const table = TableSpecSchema.safeParse(spec);
    if (!table.success) {
      return NextResponse.json(
        { error: "Table spec needs columns and rows" },
        { status: 400 },
      );
    }
    source = JSON.stringify(table.data);
  }
  if (!source) return NextResponse.json({ error: "Figure source is empty" }, { status: 400 });

  const full = await contentLimit(id, "figures");
  if (full) return full;
  const at = new Date().toISOString();
  const figure = FigureSchema.parse({
    id: repo.uid("fig_"),
    title: parsed.data.title,
    caption: parsed.data.caption,
    kind: parsed.data.kind,
    source,
    mime: null,
    createdAt: at,
    updatedAt: at,
  });
  await repo.saveFigure(id, figure);
  await repo.log(id, "figures", `Added ${figure.kind} figure “${figure.title}”`, {
    primitive: "api",
  });
  return NextResponse.json({ figure }, { status: 201 });
}
