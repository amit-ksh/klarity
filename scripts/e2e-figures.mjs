/*
 * Figures & diagrams E2E — run against a local server with
 * KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1.
 * Usage: BASE_URL=http://localhost:4317 npm run test:e2e:figures
 */
import { chromium } from "playwright-core";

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
const jsonPost = (path, data, method = "POST") =>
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

const CSV = [
  "group,score,confidence",
  "control,42,0.61",
  "control,45,0.64",
  "treatment,58,0.78",
  "treatment,61,0.81",
].join("\n");

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
await page.addInitScript(() => { try { localStorage.setItem("klarity.onboarding.v1", "1"); } catch {} });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));

let projectId;
try {
  console.log(`\nFigures E2E — ${BASE}\n`);

  const created = await jsonPost("/api/projects", {
    title: `Figures test ${Date.now()}`,
    question: "How does retrieval-augmented generation affect factual accuracy in academic writing?",
  });
  projectId = created.body?.project?.id;
  check("project created", created.res.status === 201 && Boolean(projectId), String(created.res.status));

  // CSV dataset for chart + sample rows
  const csvForm = new FormData();
  csvForm.set("file", new Blob([CSV], { type: "text/csv" }), "scores.csv");
  const csvRes = await fetch(`${BASE}/api/projects/${projectId}/dataset`, {
    method: "POST",
    headers: { Origin: BASE },
    body: csvForm,
  });
  const csvBody = await csvRes.json().catch(() => ({}));
  check("dataset uploaded", csvRes.status === 200, String(csvRes.status));
  check("dataset keeps chart sample", (csvBody.dataset?.sample?.length ?? 0) === 4, String(csvBody.dataset?.sample?.length));

  // 1 · Mermaid diagram
  const mermaid = await jsonPost(`/api/projects/${projectId}/figures`, {
    kind: "mermaid",
    title: "Study flow",
    caption: "Screening and synthesis flow.",
    source: "flowchart TD\n  A[Question] --> B[Search]\n  B --> C[Synthesise]",
  });
  check("mermaid figure created", mermaid.res.status === 201 && mermaid.body?.figure?.kind === "mermaid", String(mermaid.res.status));

  // 2 · Molecule (SMILES)
  const molecule = await jsonPost(`/api/projects/${projectId}/figures`, {
    kind: "molecule",
    title: "Aspirin",
    caption: "Acetylsalicylic acid.",
    source: "CC(=O)Oc1ccccc1C(=O)O",
  });
  check("molecule figure created", molecule.res.status === 201, String(molecule.res.status));

  // 2b · Reaction scheme (reaction SMILES)
  const reaction = await jsonPost(`/api/projects/${projectId}/figures`, {
    kind: "molecule",
    title: "Aspirin hydrolysis",
    caption: "Reaction scheme.",
    source: "CC(=O)Oc1ccccc1C(=O)O.O>>CC(=O)O.Oc1ccccc1",
  });
  check("reaction scheme created", reaction.res.status === 201, String(reaction.res.status));

  // 3 · Chart from CSV
  const chart = await jsonPost(`/api/projects/${projectId}/figures`, {
    kind: "chart",
    title: "Score by group",
    caption: "Mean score per group.",
    source: JSON.stringify({ type: "bar", x: "group", y: "score" }),
  });
  check("chart figure created", chart.res.status === 201, String(chart.res.status));
  const badChart = await jsonPost(`/api/projects/${projectId}/figures`, {
    kind: "chart",
    title: "Bad chart",
    caption: "",
    source: JSON.stringify({ type: "pie", x: "group", y: "score" }),
  });
  check("invalid chart spec rejected", badChart.res.status === 400, String(badChart.res.status));

  // 3b · Table from CSV
  const table = await jsonPost(`/api/projects/${projectId}/figures`, {
    kind: "table",
    title: "Scores table",
    caption: "Rows from the dataset.",
    source: JSON.stringify({ columns: ["group", "score"], rows: [["control", 42], ["treatment", 58]] }),
  });
  check("table figure created", table.res.status === 201, String(table.res.status));
  const badTable = await jsonPost(`/api/projects/${projectId}/figures`, {
    kind: "table",
    title: "Bad table",
    caption: "",
    source: JSON.stringify({ columns: [] }),
  });
  check("invalid table spec rejected", badTable.res.status === 400, String(badTable.res.status));

  // 4 · Image upload
  const imgForm = new FormData();
  imgForm.set("title", "Uploaded structure");
  imgForm.set("caption", "Exported from a drawing tool.");
  imgForm.set("file", new Blob([PNG_1X1], { type: "image/png" }), "structure.png");
  const uploadRes = await fetch(`${BASE}/api/projects/${projectId}/figures/upload`, {
    method: "POST",
    headers: { Origin: BASE },
    body: imgForm,
  });
  const uploadBody = await uploadRes.json().catch(() => ({}));
  check("image figure uploaded", uploadRes.status === 201 && uploadBody?.figure?.kind === "image", String(uploadRes.status));
  const imageId = uploadBody?.figure?.id;
  const imageGet = await fetch(`${BASE}/api/projects/${projectId}/figures/${imageId}/image`);
  const imageBytes = Buffer.from(await imageGet.arrayBuffer());
  check("image serves back", imageGet.status === 200 && imageGet.headers.get("content-type") === "image/png" && imageBytes.equals(PNG_1X1), String(imageGet.status));

  // Update caption/title
  const patch = await jsonPost(
    `/api/projects/${projectId}/figures/${mermaid.body.figure.id}`,
    { title: "Study flow (v2)", caption: "Updated caption." },
    "PATCH",
  );
  check("figure updated", patch.res.status === 200 && patch.body?.figure?.title === "Study flow (v2)", String(patch.res.status));

  // Bundle includes figures
  const bundle = await api(`/api/projects/${projectId}`);
  check("bundle includes 6 figures", (bundle.body?.figures?.length ?? 0) === 6, String(bundle.body?.figures?.length));

  // Manuscript appends Figures section
  await waitFor(async () => {
    const { body } = await api(`/api/projects/${projectId}`);
    return body?.project?.status === "awaiting-approval" ? body : null;
  }, "library discovery");
  await jsonPost(`/api/projects/${projectId}/approve`, {});
  await waitFor(async () => {
    const { body } = await api(`/api/projects/${projectId}`);
    return body?.project?.status === "ready" ? body : null;
  }, "synthesis");
  const paperReq = await jsonPost(`/api/projects/${projectId}/paper`, {});
  check("manuscript request accepted", paperReq.res.status === 200, String(paperReq.res.status));
  const withPaper = await waitFor(async () => {
    const { body } = await api(`/api/projects/${projectId}`);
    return body?.manuscript?.markdown?.includes("## Figures") ? body : null;
  }, "manuscript figures section");
  const md = withPaper.manuscript.markdown;
  check("manuscript lists figures", md.includes("Figure 1. Study flow (v2)") && md.includes("Figure 2. Aspirin") && md.includes("Figure 6. Uploaded structure"));

  // Browser rendering of diagrams, molecule and chart
  await page.goto(`${BASE}/projects/${projectId}?tab=figures`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=Figure 1. Study flow (v2)", { timeout: 30_000 });
  await page.waitForSelector('svg[id^="mermaid-"]', { timeout: 30_000 });
  check("mermaid diagram renders as SVG", true);
  await page.waitForSelector('svg[aria-label^="Molecular structure"]', { timeout: 30_000 });
  const moleculePaths = await page.locator('svg[aria-label^="Molecular structure"] path, svg[aria-label^="Molecular structure"] line').count();
  check("molecule renders as SVG", moleculePaths > 0, String(moleculePaths));
  await page.waitForSelector("text=Figure 3. Aspirin hydrolysis", { timeout: 30_000 });
  const moleculeSvgs = await page.locator('svg[aria-label^="Molecular structure"]').count();
  check("reaction scheme renders multiple structures", moleculeSvgs >= 3, String(moleculeSvgs));
  await page.waitForSelector("text=Figure 5. Scores table", { timeout: 30_000 });
  const tableCells = await page.locator('[data-figure-card] table td').count();
  check("table figure renders rows", tableCells >= 4, String(tableCells));
  const downloadButtons = await page.getByRole("button", { name: /^(SVG|PNG)$/ }).count();
  check("figure download buttons present", downloadButtons >= 2, String(downloadButtons));
  const chartSvg = await page.locator('svg[aria-label="bar chart of score by group"]').count();
  check("chart renders as SVG", chartSvg === 1, String(chartSvg));
  const imageLoaded = await page
    .locator('img[alt="Exported from a drawing tool."]')
    .evaluate((img) => img.complete && img.naturalWidth > 0)
    .catch(() => false);
  check("uploaded image renders", imageLoaded);
  check("no browser page errors", pageErrors.length === 0, pageErrors.slice(0, 2).join(" | "));

  // Math rendering, submission panel and template links on the Paper tab
  const paperBundle = await api(`/api/projects/${projectId}`);
  const mathMd = `${paperBundle.body.manuscript.markdown}\n\nInline math $E = mc^2$ and a block:\n\n$$\\sigma = \\sqrt{\\frac{1}{N}\\sum (x_i - \\mu)^2}$$`;
  const mathPatch = await jsonPost(`/api/projects/${projectId}/manuscript`, { markdown: mathMd }, "PATCH");
  check("manuscript math saved", mathPatch.res.status === 200, String(mathPatch.res.status));
  await page.goto(`${BASE}/projects/${projectId}?tab=paper`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("text=Submission & templates", { timeout: 30_000 });
  await page.waitForSelector("text=Suggested venues", { timeout: 10_000 });
  const templateLinks = await page.locator('a[href^="/templates/"]').count();
  check("template library linked", templateLinks === 5, String(templateLinks));
  await page.waitForSelector(".katex", { timeout: 15_000 });
  check("LaTeX math renders with KaTeX", true);
  await page.waitForSelector("text=Figure 1. Study flow (v2)", { timeout: 15_000 });
  check("paper tab shows figures", true);

  // PubChem lookup validation
  const pubchemBad = await api("/api/pubchem?query=");
  check("pubchem lookup validates query", pubchemBad.res.status === 400, String(pubchemBad.res.status));
  const pubchem = await api("/api/pubchem?query=aspirin");
  check(
    "pubchem lookup returns a structure",
    pubchem.res.status === 200 && typeof pubchem.body?.smiles === "string" && pubchem.body.smiles.length > 0,
    JSON.stringify(pubchem.body).slice(0, 120),
  );

  // Delete a figure
  const del = await api(`/api/projects/${projectId}/figures/${imageId}`, {
    method: "DELETE",
    headers: { Origin: BASE },
  });
  check("figure deleted", del.res.status === 200, String(del.res.status));
  const afterDelete = await api(`/api/projects/${projectId}`);
  check("deleted figure removed from bundle", (afterDelete.body?.figures?.length ?? 0) === 5);
  const goneImage = await fetch(`${BASE}/api/projects/${projectId}/figures/${imageId}/image`);
  check("deleted image no longer served", goneImage.status === 404, String(goneImage.status));
} catch (e) {
  failed++;
  console.error(`\nE2E error: ${e?.message ?? e}`);
} finally {
  await browser.close();
  if (projectId) {
    await fetch(`${BASE}/api/projects/${projectId}`, {
      method: "DELETE",
      headers: { Origin: BASE },
    }).catch(() => {});
  }
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
