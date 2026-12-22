import { NextResponse, type NextRequest } from "next/server";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { toBibtex } from "@/lib/citations";
import { toDocx, toJatsXml, toLatex, toPdf, toRis } from "@/lib/export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "klarity-manuscript";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;

  const format = (req.nextUrl.searchParams.get("format") ?? "md").toLowerCase();
  const [project, manuscript, review, papers] = await Promise.all([
    repo.getProject(id),
    repo.getManuscript(id),
    repo.getReview(id),
    repo.listPapers(id),
  ]);
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  const base = slug(project.title);

  if (format === "bib") {
    return new NextResponse(toBibtex(papers), {
      headers: {
        "Content-Type": "application/x-bibtex; charset=utf-8",
        "Content-Disposition": `attachment; filename="${base}.bib"`,
      },
    });
  }
  if (format === "ris") {
    return new NextResponse(toRis(papers), {
      headers: {
        "Content-Type": "application/x-research-info-systems; charset=utf-8",
        "Content-Disposition": `attachment; filename="${base}.ris"`,
      },
    });
  }

  const source = manuscript?.markdown ?? review?.markdown;
  if (!source) {
    return NextResponse.json(
      { error: "Write a review or manuscript before exporting" },
      { status: 404 },
    );
  }

  if (format === "md") {
    return new NextResponse(source, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${base}.md"`,
      },
    });
  }
  if (format === "tex") {
    return new NextResponse(toLatex(source, project.title), {
      headers: {
        "Content-Type": "application/x-tex; charset=utf-8",
        "Content-Disposition": `attachment; filename="${base}.tex"`,
      },
    });
  }
  if (format === "docx") {
    const buffer = await toDocx(source, project.title);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${base}.docx"`,
      },
    });
  }
  if (format === "pdf") {
    const bytes = await toPdf(source, project.title);
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${base}.pdf"`,
      },
    });
  }
  if (format === "jats" || format === "xml") {
    return new NextResponse(toJatsXml(source, project.title, papers), {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Content-Disposition": `attachment; filename="${base}.jats.xml"`,
      },
    });
  }
  return NextResponse.json(
    { error: "format must be one of md, tex, docx, pdf, jats, bib, ris" },
    { status: 400 },
  );
}
