/**
 * Feature E2E: full-text PDF → page-level provenance, CSV analysis, full manuscript.
 * Run against a local server: KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 LLM_API_KEY= npm run dev
 */
import { PDFDocument, StandardFonts } from "pdf-lib";

const BASE = process.env.KLARITY_BASE ?? "http://localhost:4317";
let passed = 0;
let failed = 0;

function check(name, ok, detail = "") {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function get(path) {
  const res = await fetch(`${BASE}${path}`);
  return { res, body: await res.json().catch(() => ({})) };
}

async function post(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { res, body: await res.json().catch(() => ({})) };
}

async function del(path) {
  const res = await fetch(`${BASE}${path}`, { method: "DELETE" });
  return { res, body: await res.json().catch(() => ({})) };
}

async function waitFor(fn, label, timeoutMs = 120_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await fn();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 700));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

const clean = (s) => s.replace(/[^\x20-\x7E]/g, " ").replace(/\s+/g, " ").trim();

async function makePdf(abstract) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page1 = pdf.addPage([612, 792]);
  page1.drawText("Full-text fixture", { x: 48, y: 740, size: 14, font });
  page1.drawText(clean(abstract).slice(0, 1800), {
    x: 48,
    y: 700,
    size: 10,
    font,
    lineHeight: 14,
    maxWidth: 516,
  });
  const page2 = pdf.addPage([612, 792]);
  page2.drawText("Appendix: additional detail for the full-text test.", {
    x: 48,
    y: 740,
    size: 10,
    font,
  });
  return new Uint8Array(await pdf.save());
}

const csv = `group,score,age
control,12.1,30
control,11.5,32
control,12.8,28
control,11.9,35
treatment,15.2,31
treatment,14.8,29
treatment,15.9,33
treatment,14.4,30
`;

async function main() {
  console.log(`\nKlarity feature E2E → ${BASE}\n`);

  const created = await post("/api/projects", {
    title: `Full-text feature test ${Date.now()}`,
    question:
      "How does retrieval-augmented generation affect factual accuracy and citation quality in academic writing?",
  });
  check("create project", created.res.status === 201 || created.res.status === 200, JSON.stringify(created.body).slice(0, 200));
  const id = created.body.project?.id;
  if (!id) throw new Error("No project id returned");

  const analyzed = await waitFor(async () => {
    const { body } = await get(`/api/projects/${id}`);
    return body.project?.status === "awaiting-approval" ? body : null;
  }, "library discovery");
  check("papers discovered", analyzed.papers.length > 0, `${analyzed.papers.length} papers`);

  const approved = await post(`/api/projects/${id}/approve`);
  check("approve accepted", approved.res.status === 200, JSON.stringify(approved.body).slice(0, 200));

  const ready = await waitFor(async () => {
    const { body } = await get(`/api/projects/${id}`);
    return body.project?.status === "ready" ? body : null;
  }, "synthesis");
  check("review ready", Boolean(ready.review?.markdown));
  check("evidence graph ready", (ready.graph?.themes.length ?? 0) > 0);

  const paper = ready.papers[0];
  const pdf = await makePdf(paper.abstract);
  const form = new FormData();
  form.set("paperId", paper.id);
  form.set("file", new Blob([pdf], { type: "application/pdf" }), "fixture.pdf");
  const upload = await fetch(`${BASE}/api/projects/${id}/pdf`, { method: "POST", body: form });
  const uploadBody = await upload.json().catch(() => ({}));
  check("PDF accepted", upload.status === 200, JSON.stringify(uploadBody).slice(0, 240));
  check("PDF has 2 pages", uploadBody.pages === 2, String(uploadBody.pages));

  const withText = await waitFor(async () => {
    const { body } = await get(`/api/projects/${id}`);
    const p = body.papers?.find((x) => x.id === paper.id);
    const insight = body.insights?.[paper.id];
    return p?.hasFullText && insight?.fullTextUsed ? body : null;
  }, "full-text re-analysis", 60_000);
  const fullPaper = withText.papers.find((x) => x.id === paper.id);
  check("paper marked full text", fullPaper?.hasFullText === true && fullPaper?.fullTextPages === 2, JSON.stringify(fullPaper));
  const insight = withText.insights[paper.id];
  check("analysis used full text", insight?.fullTextUsed === true);
  const sourced = insight?.claims.find((c) => c.sourceExcerpt && c.sourcePage);
  check("claim has page-level excerpt", Boolean(sourced), JSON.stringify(insight?.claims));
  check("source page is 1", sourced?.sourcePage === 1, String(sourced?.sourcePage));

  const csvForm = new FormData();
  csvForm.set("file", new Blob([csv], { type: "text/csv" }), "scores.csv");
  const csvRes = await fetch(`${BASE}/api/projects/${id}/dataset`, { method: "POST", body: csvForm });
  const csvBody = await csvRes.json().catch(() => ({}));
  check("CSV accepted", csvRes.status === 200, JSON.stringify(csvBody).slice(0, 240));
  check("CSV row count", csvBody.dataset?.rows === 8, String(csvBody.dataset?.rows));
  check("numeric columns detected", csvBody.dataset?.numeric?.length === 2, JSON.stringify(csvBody.dataset?.numeric));
  check("correlation computed", csvBody.dataset?.correlations?.length === 1, JSON.stringify(csvBody.dataset?.correlations));
  check("preview has 5 rows", csvBody.dataset?.preview?.length === 5, String(csvBody.dataset?.preview?.length));

  const write = await post(`/api/projects/${id}/paper`);
  check("paper request accepted", write.res.status === 200, JSON.stringify(write.body).slice(0, 200));
  const written = await waitFor(async () => {
    const { body } = await get(`/api/projects/${id}`);
    return body.manuscript ? body : null;
  }, "manuscript", 60_000);
  const md = written.manuscript.markdown;
  check("manuscript has abstract", md.includes("## Abstract"));
  check("manuscript has introduction", md.includes("## 1. Introduction"));
  check("manuscript has methods", md.includes("## 3. Methods"));
  check("manuscript has references", md.includes("## References"));
  check("manuscript cites papers", /\[\d+\]/.test(md));
  check("manuscript uses dataset", md.includes("scores.csv"), md.slice(0, 300));
  check("manuscript engine recorded", ["llm", "heuristic"].includes(written.manuscript.engine), written.manuscript.engine);

  if (process.env.KEEP) {
    console.log(`KEEP_PROJECT=${id}`);
  } else {
    await del(`/api/projects/${id}`);
  }
  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
