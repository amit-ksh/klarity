import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import * as repo from "@/lib/repo";
import { DraftConflict, editDraft } from "@/lib/history";
import { guard } from "@/lib/security";
import { guestLimit, publicDraft } from "@/lib/share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EditManuscriptInput = z.object({
  markdown: z.string().trim().min(20).max(200_000),
  /** Version the editor started from; a newer stored draft returns 409 instead of being overwritten. */
  baseVersion: z.string().max(64).optional(),
  authorName: z.string().trim().min(1).max(80),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const blocked = guard(req, "share:edit", 20, 60_000);
  if (blocked) return blocked;
  const { token } = await params;

  const link = await repo.getShareLink(token);
  if (!link) return NextResponse.json({ error: "Share link not found" }, { status: 404 });
  if (link.permission !== "edit") {
    return NextResponse.json({ error: "This link does not allow editing" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = EditManuscriptInput.safeParse(body);
  if (!parsed.success) {
    const unnamed = parsed.error.issues.some((i) => i.path[0] === "authorName");
    return NextResponse.json(
      { error: unnamed ? "Add your name before editing" : "The draft is too short or too long" },
      { status: 400 },
    );
  }

  const limited = await guestLimit(token, "edits");
  if (limited) return limited;
  let manuscript;
  try {
    manuscript = await editDraft(
      link.projectId,
      "manuscript",
      parsed.data.markdown,
      { source: "share", author: { id: null, name: parsed.data.authorName } },
      parsed.data.baseVersion,
    );
  } catch (e) {
    if (e instanceof DraftConflict) {
      return NextResponse.json(
        { error: "Someone else saved a newer version of this draft", manuscript: publicDraft(e.current) },
        { status: 409 },
      );
    }
    throw e;
  }
  if (!manuscript) {
    return NextResponse.json({ error: "No manuscript draft to edit yet" }, { status: 404 });
  }
  await repo.log(link.projectId, "share", `Manuscript edited by ${parsed.data.authorName} (guest, share link)`, {
    level: "info",
  });
  return NextResponse.json({ manuscript: publicDraft(manuscript) });
}
