import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentUser } from "@/lib/auth";
import * as repo from "@/lib/repo";
import { guard } from "@/lib/security";
import { db } from "@/lib/store";
import { use } from "@/lib/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FeedbackInput = z.object({
  kind: z.enum(["general", "bug", "idea"]).default("general"),
  message: z.string().trim().min(5).max(2000),
  path: z.string().trim().max(300).optional(),
});

type FeedbackRecord = {
  id: string;
  kind: "general" | "bug" | "idea";
  message: string;
  path: string | null;
  userId: string | null;
  email: string | null;
  createdAt: string;
};

export async function POST(req: NextRequest) {
  const blocked = guard(req, "feedback", 10);
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = FeedbackInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Tell us a little more (5–2000 characters)." },
      { status: 400 },
    );
  }

  const user = await currentUser();
  // Signed-out visitors share one allowance, because an address is easy to make up.
  if (!(await use(user ? user.id : "visitors", "feedback", "day", user ? 30 : 300))) {
    return NextResponse.json({ error: "That's a lot of feedback for one day. Try again tomorrow." }, { status: 429 });
  }
  const createdAt = new Date().toISOString();
  const id = repo.uid("fb_");
  const record: FeedbackRecord = {
    id,
    kind: parsed.data.kind,
    message: parsed.data.message,
    path: parsed.data.path ?? null,
    userId: user?.id ?? null,
    email: user?.email ?? null,
    createdAt,
  };
  await db.put(`FEEDBACK`, `${createdAt}#${id}`, record);
  return NextResponse.json({ ok: true, id }, { status: 201 });
}
