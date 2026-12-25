import { NextResponse, type NextRequest } from "next/server";
import { ChartSpecSchema, TableSpecSchema, UpdateFigureInput } from "@/lib/schemas";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; figureId: string }> },
) {
  const blocked = guard(req, "figures:update", 60);
  if (blocked) return blocked;
  const { id, figureId } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  const figure = await repo.getFigure(id, figureId);
  if (!figure) return NextResponse.json({ error: "Figure not found" }, { status: 404 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = UpdateFigureInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid figure update" }, { status: 400 });
  }
  let source = parsed.data.source;
  if (source !== undefined) {
    source = source.trim();
    if (figure.kind === "image") {
      return NextResponse.json({ error: "Image figures cannot change source" }, { status: 400 });
    }
    if (figure.kind === "chart") {
      try {
        const chart = ChartSpecSchema.safeParse(JSON.parse(source));
        if (!chart.success) throw new Error();
        source = JSON.stringify(chart.data);
      } catch {
        return NextResponse.json(
          { error: "Chart spec needs type (bar|line|scatter), x and y columns" },
          { status: 400 },
        );
      }
    }
    if (figure.kind === "table") {
      try {
        const table = TableSpecSchema.safeParse(JSON.parse(source));
        if (!table.success) throw new Error();
        source = JSON.stringify(table.data);
      } catch {
        return NextResponse.json({ error: "Table spec needs columns and rows" }, { status: 400 });
      }
    }
    if (!source) return NextResponse.json({ error: "Figure source is empty" }, { status: 400 });
  }

  const next = {
    ...figure,
    ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
    ...(parsed.data.caption !== undefined ? { caption: parsed.data.caption } : {}),
    ...(source !== undefined ? { source } : {}),
    updatedAt: new Date().toISOString(),
  };
  await repo.saveFigure(id, next);
  return NextResponse.json({ figure: next });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; figureId: string }> },
) {
  const blocked = guard(req, "figures:delete", 60);
  if (blocked) return blocked;
  const { id, figureId } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  const figure = await repo.getFigure(id, figureId);
  if (!figure) return NextResponse.json({ error: "Figure not found" }, { status: 404 });
  await repo.deleteFigure(id, figureId);
  return NextResponse.json({ ok: true, id: figureId });
}
