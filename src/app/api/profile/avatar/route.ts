import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { guard } from "@/lib/security";
import { db } from "@/lib/store";

export const dynamic = "force-dynamic";

const DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const MAX_CHARS = 300_000;

type AvatarRecord = { dataUrl: string };

const pkFor = (userId: string) => `USER#${userId}`;
const SK = "AVATAR";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const row = await db.get<AvatarRecord>(pkFor(user.id), SK);
  return NextResponse.json({ avatar: row?.dataUrl ?? null });
}

export async function PUT(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const blocked = guard(req, "profile:avatar", 20);
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const dataUrl = (body as { dataUrl?: unknown } | null)?.dataUrl;
  if (typeof dataUrl !== "string" || !DATA_URL.test(dataUrl)) {
    return NextResponse.json(
      { error: "Upload a PNG, JPEG or WebP image." },
      { status: 400 },
    );
  }
  if (dataUrl.length > MAX_CHARS) {
    return NextResponse.json({ error: "Image is too large." }, { status: 413 });
  }

  await db.put<AvatarRecord>(pkFor(user.id), SK, { dataUrl });
  return NextResponse.json({ avatar: dataUrl });
}

export async function DELETE(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const blocked = guard(req, "profile:avatar", 20);
  if (blocked) return blocked;
  await db.del(pkFor(user.id), SK);
  return NextResponse.json({ avatar: null });
}
