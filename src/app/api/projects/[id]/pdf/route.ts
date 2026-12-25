import { NextResponse, type NextRequest } from "next/server";
import { spendAi } from "@/lib/ai-allowance";
import { extractText, getDocumentProxy } from "unpdf";
import { MAX_PAGE_CHARS, MAX_PDF_PAGES } from "@/lib/content-limits";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { getEntitlement } from "@/lib/billing";
import { reanalyzePaper } from "@/lib/runtime";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "pdf:upload", 10);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  const entitlement = await getEntitlement(access.billingId);
  if (entitlement.plan !== "pro") {
    return NextResponse.json(
      { error: "Full-text PDFs are a Pro feature", code: "upgrade_required" },
      { status: 402 },
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data" }, { status: 400 });
  }
  const paperId = String(form.get("paperId") ?? "");
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Attach a PDF file" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "PDF is larger than 5 MB" }, { status: 413 });
  }
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    return NextResponse.json({ error: "Only PDF files are accepted" }, { status: 415 });
  }
  const paper = await repo.getPaper(id, paperId);
  if (!paper) return NextResponse.json({ error: "Paper not found" }, { status: 404 });

  let pages: string[];
  try {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const document = await getDocumentProxy(buffer);
    if (document.numPages > MAX_PDF_PAGES) {
      return NextResponse.json({ error: `The PDF has more than ${MAX_PDF_PAGES} pages` }, { status: 413 });
    }
    const extracted = await extractText(document, { mergePages: false });
    pages = (extracted.text as string[]).map((page) => page.trim().slice(0, MAX_PAGE_CHARS)).filter(Boolean);
  } catch (e) {
    return NextResponse.json(
      { error: `Could not read the PDF: ${(e as Error).message}` },
      { status: 422 },
    );
  }
  if (!pages.length) {
    return NextResponse.json(
      { error: "No extractable text found. The PDF may be scanned images." },
      { status: 422 },
    );
  }

  const spent = await spendAi(access.billingId, "paper");
  if (spent) return spent;

  await repo.saveFullText(id, paperId, pages);
  await repo.log(id, "full-text", `Uploaded ${pages.length} pages for “${paper.title}”`, {
    primitive: "api",
  });
  const runtime = await reanalyzePaper(id, paperId);
  return NextResponse.json({ ok: true, pages: pages.length, runtime });
}
