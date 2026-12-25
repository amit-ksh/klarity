import { NextResponse, type NextRequest } from "next/server";
import { ImportReferencesInput, PaperSchema, type Paper } from "@/lib/schemas";
import { changingLibrary, LIBRARY_FULL, QuotaExceededError } from "@/lib/limits";
import { parseBibtex, parseRis } from "@/lib/citations";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Save the references that aren't in the library yet, as far as there is room. */
async function importInto(id: string, refs: ReturnType<typeof parseBibtex>, room: number) {
  const existing = await repo.listPapers(id);
  const seen = new Set(existing.map((p) => p.title.trim().toLowerCase()));
  let skipped = 0;
  let overLimit = 0;
  const created: Paper[] = [];
  for (const ref of refs) {
    const key = ref.title.trim().toLowerCase();
    if (!key || seen.has(key)) {
      skipped++;
      continue;
    }
    if (created.length >= room) {
      overLimit++;
      continue;
    }
    seen.add(key);
    const paper = PaperSchema.parse({
      id: repo.uid("imp_"),
      source: "imported",
      title: ref.title,
      abstract: ref.abstract,
      year: ref.year,
      authors: ref.authors,
      venue: ref.venue,
      url: ref.url,
      citations: 0,
      topics: [],
      pinned: false,
      addedAt: new Date().toISOString(),
      fromMonitor: false,
      hasFullText: false,
      fullTextPages: 0,
    });
    await repo.savePaper(id, paper);
    created.push(paper);
  }
  return { created, skipped, overLimit };
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "papers:import", 10);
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
  const parsed = ImportReferencesInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Send { format: 'bibtex' | 'ris', text }" },
      { status: 400 },
    );
  }

  const refs = parsed.data.format === "bibtex" ? parseBibtex(parsed.data.text) : parseRis(parsed.data.text);
  if (!refs.length) {
    return NextResponse.json(
      { error: `No references found — check that the text is valid ${parsed.data.format.toUpperCase()}.` },
      { status: 422 },
    );
  }

  let result;
  try {
    result = await changingLibrary(access.project, async (room) => (room ? importInto(id, refs, room) : null));
  } catch (e) {
    if (e instanceof QuotaExceededError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  if (!result) return NextResponse.json({ error: LIBRARY_FULL, code: "upgrade_required" }, { status: 402 });
  const { created, skipped, overLimit } = result;
  const imported = created.length;
  if (imported) {
    await repo.log(id, "references", `Imported ${imported} reference${imported === 1 ? "" : "s"}`, {
      primitive: "api",
    });
  }
  return NextResponse.json({ imported, skipped, overLimit, papers: created }, { status: 201 });
}
