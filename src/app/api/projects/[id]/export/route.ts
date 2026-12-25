import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { MARK, resolveReferences, styleDraft } from "@/lib/citation-style";
import { formatCitation, toBibtex } from "@/lib/citations";
import { toDocx, toJatsXml, toLatex, toMarkdownFile, toPdf, toRis, zipWithFigures } from "@/lib/export";
import { collectFigures } from "@/lib/export-figures";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PICTURES = 40;
const MAX_PICTURE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 5 * 1024 * 1024;

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "klarity-manuscript";

const file = (body: BodyInit, type: string, name: string) =>
  new NextResponse(body, {
    headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"` },
  });

async function exportDraft(
  req: NextRequest,
  params: Promise<{ id: string }>,
  rendered: Map<string, Uint8Array>,
) {
  const { id } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;

  const format = (req.nextUrl.searchParams.get("format") ?? "md").toLowerCase();
  const { project } = access;
  const [manuscript, review, papers] = await Promise.all([
    repo.getManuscript(id),
    repo.getReview(id),
    repo.listPapers(id),
  ]);
  const base = slug(project.title);
  await audit("project.exported", { accountId: access.billingId, actorId: access.userId, projectId: id, detail: { format: format.slice(0, 10) } });

  if (format === "bib") return file(toBibtex(papers), "application/x-bibtex; charset=utf-8", `${base}.bib`);
  if (format === "ris") {
    return file(toRis(papers), "application/x-research-info-systems; charset=utf-8", `${base}.ris`);
  }

  const draft = manuscript ?? review;
  if (!draft) {
    return NextResponse.json(
      { error: "Write a review or manuscript before exporting" },
      { status: 404 },
    );
  }
  const figures = await collectFigures(id, draft.markdown, rendered);
  const references = resolveReferences(draft.markdown, draft.references ?? review?.references, papers);
  const style = project.citationStyle;
  const source = styleDraft(draft.markdown, references, papers, style).markdown;

  if (format === "docx") {
    return file(
      new Uint8Array(await toDocx(source, project.title, figures)),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      `${base}.docx`,
    );
  }
  if (format === "pdf") {
    return file(Buffer.from(await toPdf(source, project.title, figures)), "application/pdf", `${base}.pdf`);
  }

  // Text formats refer to picture files, so they are zipped together when there are any.
  const text = (content: string, type: string, extension: string) => {
    const zip = zipWithFigures(`${base}.${extension}`, content, figures);
    return zip
      ? file(Buffer.from(zip), "application/zip", `${base}-${extension.replace(".", "-")}.zip`)
      : file(content, `${type}; charset=utf-8`, `${base}.${extension}`);
  };
  if (format === "md") return text(toMarkdownFile(source, figures), "text/markdown", "md");
  if (format === "tex") return text(toLatex(source, project.title, figures), "application/x-tex", "tex");
  if (format === "jats" || format === "xml") {
    const cited = new Set([...source.matchAll(MARK)].map((m) => Number(m[1])));
    const listed = references.flatMap(({ n, paperId }) => {
      const paper = papers.find((p) => p.id === paperId);
      return paper && (!style || cited.has(n)) ? [{ n, text: formatCitation(paper, style ?? "apa") }] : [];
    });
    return text(toJatsXml(source, project.title, listed, figures), "application/xml", "jats.xml");
  }
  return NextResponse.json(
    { error: "format must be one of md, tex, docx, pdf, jats, bib, ris" },
    { status: 400 },
  );
}

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  return exportDraft(req, params, new Map());
}

/**
 * Same export, with pictures of the embedded diagrams, charts and molecules, which only
 * a browser can draw. Form fields are figure ids. Nothing is stored, so this needs no
 * more than read access.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const blocked = guard(req, "export:draft", 20);
  if (blocked) return blocked;
  // Check access before reading a large body.
  const access = await getProjectAccess((await params).id, "viewer");
  if (access.response) return access.response;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data" }, { status: 400 });
  }
  const rendered = new Map<string, Uint8Array>();
  let total = 0;
  for (const [id, value] of form) {
    if (!(value instanceof File)) continue;
    total += value.size;
    if (rendered.size >= MAX_PICTURES || value.size > MAX_PICTURE_BYTES || total > MAX_TOTAL_BYTES) {
      return NextResponse.json({ error: "The figures are too large to export together" }, { status: 413 });
    }
    rendered.set(id, new Uint8Array(await value.arrayBuffer()));
  }
  return exportDraft(req, params, rendered);
}
