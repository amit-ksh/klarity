/*
 * Research workflow E2E — screening, reference import, full-text annotations,
 * statistics, draft editing and export.
 * Run against a local server with KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1.
 */
import { chromium } from "playwright-core";
import { PDFDocument, StandardFonts } from "pdf-lib";

const BASE = process.env.BASE_URL ?? "http://localhost:4317";
const executablePath =
  process.env.CHROME_PATH ??
  `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1259\\chrome-win64\\chrome.exe`;

let passed = 0;
let failed = 0;
const check = (name, ok, detail = "") => {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
};

async function api(path, init) {
  const res = await fetch(BASE + path, init);
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { res, body };
}
const json = (path, data, method = "POST") =>
  api(path, {
    method,
    headers: { "Content-Type": "application/json", Origin: BASE },
    body: JSON.stringify(data),
  });

async function waitFor(fn, label, timeout = 120_000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await fn();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 1_500));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function makePdf() {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([612, 792]);
  page.drawText("Klarity full-text fixture page one", { x: 48, y: 740, size: 14, font });
  page.drawText("The treatment improved retention compared with the control group.", {
    x: 48,
    y: 700,
    size: 11,
    font,
  });
  const page2 = pdf.addPage([612, 792]);
  page2.drawText("Second page with limitations of the study.", { x: 48, y: 740, size: 11, font });
  return Buffer.from(await pdf.save());
}

const CSV = [
  "group,score,confidence",
  "control,42,0.61",
  "control,45,0.64",
  "control,41,0.60",
  "treatment,58,0.78",
  "treatment,61,0.81",
  "treatment,59,0.79",
].join("\n");

const BIBTEX = `@article{smith2024,
  title = {Spaced repetition and long-term retention},
  author = {Smith, Jane and Doe, John},
  year = {2024},
  journal = {Journal of Learning Science}
}

@article{jones2023,
  title = {Active recall versus rereading},
  author = {Jones, Alex},
  year = {2023},
  journal = {Educational Psychology Review}
}`;

const RIS = `TY  - JOUR
TI  - Sleep and memory consolidation in students
AU  - Patel, Maya
PY  - 2022
JO  - Sleep Research
ER  - `;

const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
await page.addInitScript(() => { try { localStorage.setItem("klarity.onboarding.v1", "1"); } catch {} });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));

let projectId;
try {
  console.log(`\nResearch workflow E2E — ${BASE}\n`);

  const created = await json("/api/projects", {
    title: `Research workflow ${Date.now()}`,
    question: "How does retrieval-augmented generation affect factual accuracy in academic writing?",
  });
  projectId = created.body?.project?.id;
  check("project created", created.res.status === 201 && Boolean(projectId));

  const discovered = await waitFor(async () => {
    const { body } = await api(`/api/projects/${projectId}`);
    return body?.project?.status === "awaiting-approval" ? body : null;
  }, "discovery");
  await json(`/api/projects/${projectId}/approve`, {});
  const ready = await waitFor(async () => {
    const { body } = await api(`/api/projects/${projectId}`);
    return body?.project?.status === "ready" ? body : null;
  }, "synthesis");
  const papers = ready.papers;

  // 1 · Screening
  const screenA = await json(`/api/projects/${projectId}/screening`, {
    paperId: papers[0].id,
    decision: "include",
    reason: "",
    notes: "Relevant",
  });
  const screenB = await json(`/api/projects/${projectId}/screening`, {
    paperId: papers[1].id,
    decision: "exclude",
    reason: "Wrong population",
    notes: "",
  });
  check("screening decisions saved", screenA.res.status === 200 && screenB.res.status === 200);
  const bundle1 = await api(`/api/projects/${projectId}`);
  check("bundle includes screening", bundle1.body?.screening?.length === 2, String(bundle1.body?.screening?.length));

  // 2 · Reference import (BibTeX + RIS, dedupe)
  const bib = await json(`/api/projects/${projectId}/papers/import`, { format: "bibtex", text: BIBTEX });
  check("bibtex imported", bib.res.status === 201 && bib.body?.imported === 2, JSON.stringify(bib.body)?.slice(0, 120));
  const ris = await json(`/api/projects/${projectId}/papers/import`, { format: "ris", text: RIS });
  check("ris imported", ris.res.status === 201 && ris.body?.imported === 1, JSON.stringify(ris.body)?.slice(0, 120));
  const bibDup = await json(`/api/projects/${projectId}/papers/import`, { format: "bibtex", text: BIBTEX });
  check("duplicate import skipped", bibDup.body?.imported === 0 && bibDup.body?.skipped === 2, JSON.stringify(bibDup.body)?.slice(0, 120));
  const bundle2 = await api(`/api/projects/${projectId}`);
  const imported = (bundle2.body?.papers ?? []).filter((p) => p.source === "imported");
  check("imported papers in library", imported.length === 3, String(imported.length));
  check("imported metadata parsed", imported.some((p) => p.title.includes("Spaced repetition") && p.authors.includes("Jane Smith") && p.year === 2024));

  // 3 · Full text + annotations
  const pdf = await makePdf();
  const form = new FormData();
  form.set("paperId", papers[0].id);
  form.set("file", new Blob([pdf], { type: "application/pdf" }), "paper.pdf");
  const upload = await fetch(`${BASE}/api/projects/${projectId}/pdf`, { method: "POST", headers: { Origin: BASE }, body: form });
  check("full-text pdf uploaded", upload.status === 200, String(upload.status));
  const ft = await api(`/api/projects/${projectId}/papers/${papers[0].id}/fulltext`);
  check("full text pages served", ft.res.status === 200 && ft.body?.pages?.length === 2, String(ft.body?.pages?.length));
  const ann = await json(`/api/projects/${projectId}/annotations`, {
    paperId: papers[0].id,
    page: 1,
    quote: "The treatment improved retention",
    note: "Key effect — cite in Results.",
  });
  check("annotation saved", ann.res.status === 201);
  const annId = ann.body?.annotation?.id;
  const bundle3 = await api(`/api/projects/${projectId}`);
  check("bundle includes annotation", (bundle3.body?.annotations ?? []).some((a) => a.id === annId));
  const annDel = await api(`/api/projects/${projectId}/annotations/${annId}`, { method: "DELETE", headers: { Origin: BASE } });
  check("annotation deleted", annDel.res.status === 200);
  await json(`/api/projects/${projectId}/annotations`, {
    paperId: papers[0].id,
    page: 2,
    quote: "",
    note: "Keep for UI check.",
  });

  // 4 · Statistics
  const csvForm = new FormData();
  csvForm.set("file", new Blob([CSV], { type: "text/csv" }), "scores.csv");
  const csvRes = await fetch(`${BASE}/api/projects/${projectId}/dataset`, { method: "POST", headers: { Origin: BASE }, body: csvForm });
  const csvBody = await csvRes.json().catch(() => ({}));
  check("dataset analysed", csvRes.status === 200, String(csvRes.status));
  check("regressions computed", (csvBody.dataset?.regressions?.length ?? 0) === 2, String(csvBody.dataset?.regressions?.length));
  const reg = csvBody.dataset?.regressions?.find((r) => r.x === "score" && r.y === "confidence");
  check("regression has slope and p", Boolean(reg) && Number.isFinite(reg.slope) && reg.p != null && reg.r2 > 0.9, JSON.stringify(reg));
  const ttest = csvBody.dataset?.tests?.find((t) => t.kind === "t-test" && t.valueColumn === "score");
  check("welch t-test computed", Boolean(ttest) && Number.isFinite(ttest.statistic) && ttest.p != null && ttest.p < 0.05, JSON.stringify(ttest));
  check("effect size reported", Boolean(ttest?.effectSize) && ttest.effectLabel === "Cohen's d");

  // 5 · Draft editing
  const paperReq = await json(`/api/projects/${projectId}/paper`, {});
  check("manuscript written", paperReq.res.status === 200, String(paperReq.res.status));
  const withPaper = await waitFor(async () => {
    const { body } = await api(`/api/projects/${projectId}`);
    return body?.manuscript?.markdown ? body : null;
  }, "manuscript");
  const editedMd = `${withPaper.manuscript.markdown}\n\n## Author note\n\nEdited by the researcher.`;
  const patchPaper = await json(`/api/projects/${projectId}/manuscript`, { markdown: editedMd }, "PATCH");
  check("manuscript edit saved", patchPaper.res.status === 200 && Boolean(patchPaper.body?.manuscript?.editedAt));
  const patchReview = await json(
    `/api/projects/${projectId}/review`,
    { markdown: `${withPaper.review.markdown}\n\n## My note\n\nReviewed by hand.` },
    "PATCH",
  );
  check("review edit saved", patchReview.res.status === 200 && Boolean(patchReview.body?.review?.editedAt));

  // 6 · Export
  const md = await api(`/api/projects/${projectId}/export?format=md`);
  check("markdown export", md.res.status === 200 && String(md.body).includes("Edited by the researcher."));
  const tex = await fetch(`${BASE}/api/projects/${projectId}/export?format=tex`);
  const texText = await tex.text();
  check(
    "latex export",
    tex.status === 200 &&
      texText.includes("\\documentclass") &&
      (texText.includes("\\section") || texText.includes("\\subsection")),
    `${tex.status} ${texText.length}`,
  );
  const docx = await fetch(`${BASE}/api/projects/${projectId}/export?format=docx`);
  const docxBuf = Buffer.from(await docx.arrayBuffer());
  check("docx export", docx.status === 200 && docxBuf[0] === 0x50 && docxBuf[1] === 0x4b, `${docx.status} ${docxBuf.length}`);
  const pdfExp = await fetch(`${BASE}/api/projects/${projectId}/export?format=pdf`);
  const pdfBuf = Buffer.from(await pdfExp.arrayBuffer());
  check("pdf export", pdfExp.status === 200 && pdfBuf.subarray(0, 4).toString() === "%PDF", `${pdfExp.status} ${pdfBuf.length}`);
  const badFormat = await fetch(`${BASE}/api/projects/${projectId}/export?format=doc`);
  check("unknown export format rejected", badFormat.status === 400, String(badFormat.status));

  // 7 · Browser UI
  await page.goto(`${BASE}/projects/${projectId}?tab=screen`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=PRISMA screening", { timeout: 30_000 });
  await page.waitForSelector("text=Add PRISMA flow as figure", { timeout: 10_000 });
  check("screening tab renders", true);

  await page.goto(`${BASE}/projects/${projectId}?tab=data`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=Linear regressions", { timeout: 30_000 });
  await page.waitForSelector("text=Group comparisons", { timeout: 10_000 });
  check("data tab shows regressions and tests", true);

  await page.goto(`${BASE}/projects/${projectId}?tab=paper`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=Export DOCX", { timeout: 30_000 });
  await page.waitForSelector("text=Edit draft", { timeout: 10_000 });
  check("paper tab shows export and edit", true);

  await page.goto(`${BASE}/projects/${projectId}?tab=review`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("select[aria-label='Citation style']", { timeout: 30_000 });
  check("review tab shows citation styles", true);

  await page.goto(`${BASE}/projects/${projectId}?tab=library`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=Import references", { timeout: 30_000 });
  await page.getByRole("button", { name: /read & annotate/i }).first().click();
  await page.waitForSelector("text=Keep for UI check.", { timeout: 15_000 });
  check("full-text reader shows annotations", true);

  check("no browser page errors", pageErrors.length === 0, pageErrors.slice(0, 2).join(" | "));
} catch (e) {
  failed++;
  console.error(`\nE2E error: ${e?.message ?? e}`);
} finally {
  await browser.close();
  if (projectId) {
    await fetch(`${BASE}/api/projects/${projectId}`, { method: "DELETE", headers: { Origin: BASE } }).catch(() => {});
  }
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
