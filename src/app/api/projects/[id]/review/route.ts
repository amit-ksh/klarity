import { NextResponse, type NextRequest } from "next/server";
import { UpdateDraftInput } from "@/lib/schemas";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "review:edit", 30);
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
  const parsed = UpdateDraftInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Review text is required" }, { status: 400 });
  }
  const review = await repo.updateReviewMarkdown(id, parsed.data.markdown);
  if (!review) {
    return NextResponse.json({ error: "No review to edit yet" }, { status: 404 });
  }
  await repo.log(id, "review-edit", "Review edited by hand", { primitive: "api" });
  return NextResponse.json({ review });
}
