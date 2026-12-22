import { NextResponse, type NextRequest } from "next/server";
import { FigureSchema } from "@/lib/schemas";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 4 * 1024 * 1024;
const ALLOWED = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
  "image/gif",
]);

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "figures:upload", 15);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Attach an image file" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "Image is larger than 4 MB" }, { status: 413 });
  }
  let mime = file.type;
  if (!ALLOWED.has(mime)) {
    const name = file.name.toLowerCase();
    if (name.endsWith(".svg")) mime = "image/svg+xml";
    else if (name.endsWith(".png")) mime = "image/png";
    else if (name.endsWith(".jpg") || name.endsWith(".jpeg")) mime = "image/jpeg";
    else if (name.endsWith(".webp")) mime = "image/webp";
    else if (name.endsWith(".gif")) mime = "image/gif";
    else {
      return NextResponse.json(
        { error: "Only PNG, JPEG, WebP, GIF or SVG images are accepted" },
        { status: 415 },
      );
    }
  }

  const title = String(form.get("title") ?? "").trim().slice(0, 120);
  if (!title) return NextResponse.json({ error: "A title is required" }, { status: 400 });
  const caption = String(form.get("caption") ?? "").trim().slice(0, 600);

  const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
  const at = new Date().toISOString();
  const figure = FigureSchema.parse({
    id: repo.uid("fig_"),
    title,
    caption,
    kind: "image",
    source: "",
    mime,
    createdAt: at,
    updatedAt: at,
  });
  await repo.saveFigureAsset(id, figure.id, mime, base64);
  await repo.saveFigure(id, figure);
  await repo.log(id, "figures", `Uploaded image figure “${figure.title}”`, { primitive: "api" });
  return NextResponse.json({ figure }, { status: 201 });
}
