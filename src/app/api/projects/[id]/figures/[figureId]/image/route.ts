import { NextResponse, type NextRequest } from "next/server";
import { readImage } from "@/lib/files";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; figureId: string }> },
) {
  const { id, figureId } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;
  const figure = await repo.getFigure(id, figureId);
  if (!figure || figure.kind !== "image") {
    return NextResponse.json({ error: "Figure not found" }, { status: 404 });
  }
  const asset = await readImage(id, figureId);
  if (!asset) return NextResponse.json({ error: "Image not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(asset.buffer), {
    status: 200,
    headers: {
      "Content-Type": asset.mime,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
