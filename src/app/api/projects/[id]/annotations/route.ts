import { NextResponse, type NextRequest } from "next/server";
import { contentLimit } from "@/lib/content-limits";
import { AnnotationInput, AnnotationSchema } from "@/lib/schemas";
import * as repo from "@/lib/repo";
import { displayName, getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;
  return NextResponse.json({ annotations: await repo.listAnnotations(id) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "annotations:create", 60);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "commenter");
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = AnnotationInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid annotation" }, { status: 400 });
  }
  const paper = await repo.getPaper(id, parsed.data.paperId);
  if (!paper) return NextResponse.json({ error: "Paper not found" }, { status: 404 });

  const full = await contentLimit(id, "annotations");
  if (full) return full;
  const annotation = AnnotationSchema.parse({
    id: repo.uid("ann_"),
    ...parsed.data,
    authorId: access.userId,
    authorName: displayName(access.user),
    createdAt: new Date().toISOString(),
  });
  await repo.saveAnnotation(id, annotation);
  return NextResponse.json({ annotation }, { status: 201 });
}
