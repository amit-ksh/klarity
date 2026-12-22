import { NextResponse, type NextRequest } from "next/server";
import { ImportReferencesInput, PaperSchema } from "@/lib/schemas";
import { parseBibtex, parseRis } from "@/lib/citations";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

  const existing = await repo.listPapers(id);
  const seen = new Set(existing.map((p) => p.title.trim().toLowerCase()));
  let imported = 0;
  let skipped = 0;
  const created = [];
  for (const ref of refs) {
    const key = ref.title.trim().toLowerCase();
    if (!key || seen.has(key)) {
      skipped++;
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
    imported++;
  }
  if (imported) {
    await repo.log(id, "references", `Imported ${imported} reference${imported === 1 ? "" : "s"}`, {
      primitive: "api",
    });
  }
  return NextResponse.json({ imported, skipped, papers: created }, { status: 201 });
}
