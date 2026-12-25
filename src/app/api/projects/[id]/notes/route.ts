import { NextResponse, type NextRequest } from "next/server";
import { contentLimit } from "@/lib/content-limits";
import { CreateNoteInput, NoteSchema } from "@/lib/schemas";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { spendAi } from "@/lib/ai-allowance";
import { notesUpdated, runtimeMode } from "@/lib/runtime";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;
  return NextResponse.json({ notes: await repo.listNotes(id) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "notes:create", 30);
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
  const parsed = CreateNoteInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid note",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 },
    );
  }

  const full = await contentLimit(id, "notes");
  if (full) return full;
  const note = NoteSchema.parse({
    id: repo.uid("n_"),
    text: parsed.data.text,
    kind: parsed.data.kind,
    paperId: parsed.data.paperId,
    createdAt: new Date().toISOString(),
  });
  await repo.saveNote(id, note);
  await repo.log(id, "notes", `Note added (${note.kind})`, { primitive: "debounce" });
  // The note is saved either way. Without allowance the summary waits for the next note.
  const runtime = (await spendAi(access.billingId, "note")) ? runtimeMode() : await notesUpdated(id);
  return NextResponse.json({ note, runtime }, { status: 201 });
}
