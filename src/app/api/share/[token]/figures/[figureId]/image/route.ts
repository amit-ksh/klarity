import { NextResponse, type NextRequest } from "next/server";
import { readImage } from "@/lib/files";
import * as repo from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string; figureId: string }> },
) {
  const { token, figureId } = await params;
  const link = await repo.getShareLink(token);
  if (!link) return NextResponse.json({ error: "Share link not found" }, { status: 404 });
  const figure = await repo.getFigure(link.projectId, figureId);
  if (!figure || figure.kind !== "image") {
    return NextResponse.json({ error: "Figure not found" }, { status: 404 });
  }
  const asset = await readImage(link.projectId, figureId);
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
