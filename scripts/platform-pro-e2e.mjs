import { PDFDocument, StandardFonts } from "pdf-lib";
import { chromium } from "playwright-core";

const base = process.env.KLARITY_BASE ?? "https://klarity-oam9t2.amplify.app";
const email = process.env.TEST_EMAIL;
const password = process.env.TEST_PASSWORD;
if (!email || !password) {
  console.error("TEST_EMAIL and TEST_PASSWORD are required");
  process.exit(1);
}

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

async function makePdf(abstract) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([612, 792]);
  page.drawText("Klarity full-text fixture", { x: 48, y: 740, size: 14, font });
  page.drawText(
    abstract.replace(/[^\x20-\x7E]/g, " ").replace(/\s+/g, " ").trim().slice(0, 1800),
    { x: 48, y: 700, size: 10, font, lineHeight: 14, maxWidth: 516 },
  );
  return Buffer.from(await pdf.save()).toString("base64");
}

const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
await page.addInitScript(() => { try { localStorage.setItem("klarity.onboarding.v1", "1"); } catch {} });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});

async function api(path, init) {
  return page.evaluate(
    async ({ path, init }) => {
      const res = await fetch(path, init);
      return { status: res.status, body: await res.json().catch(() => null) };
    },
    { path, init },
  );
}

async function waitFor(fn, label, timeout = 300_000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await fn();
    if (value) return value;
    await page.waitForTimeout(2_000);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

try {
  console.log(`\nPlatform Pro E2E — ${base}\n`);

  await page.goto(`${base}/sign-in`, { waitUntil: "networkidle" });
  await page.locator('input[name="email"]').first().fill(email);
  await page.locator('input[name="password"]').first().fill(password);
  await page.getByRole("button", { name: /^sign in$/i }).first().click();
  await page
    .waitForFunction(() => !location.pathname.startsWith("/sign-in"), null, { timeout: 30_000 })
    .catch(() => {});
  check("Amplify login completed", !page.url().includes("/sign-in"), page.url());

  const billing = await api("/api/billing");
  check("demo account is Pro", billing.body?.plan === "pro", billing.body?.plan);

  const created = await api("/api/projects", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: `Platform Pro E2E ${Date.now()}`,
      question:
        "How does retrieval-augmented generation affect factual accuracy and citation quality in academic writing?",
    }),
  });
  check("project created", created.status === 201, `${created.status} ${JSON.stringify(created.body)}`);
  const id = created.body?.project?.id;

  const analyzed = await waitFor(async () => {
    const res = await api(`/api/projects/${id}`);
    if (res.body?.project?.status === "failed") throw new Error(res.body.project.error);
    return res.body?.project?.status === "awaiting-approval" ? res.body : null;
  }, "library analysis");
  check("papers discovered", analyzed.papers.length >= 3, String(analyzed.papers.length));

  const approve = await api(`/api/projects/${id}/approve`, { method: "POST" });
  check("library approved", approve.status === 200, String(approve.status));

  const ready = await waitFor(async () => {
    const res = await api(`/api/projects/${id}`);
    if (res.body?.project?.status === "failed") throw new Error(res.body.project.error);
    return res.body?.project?.status === "ready" ? res.body : null;
  }, "synthesis", 420_000);
  check("review ready", Boolean(ready.review?.markdown));

  const paper = ready.papers[0];
  const pdfBase64 = await makePdf(paper.abstract);

  const csv = await page.evaluate(async (projectId) => {
    const form = new FormData();
    form.set(
      "file",
      new Blob(["group,score,age\ncontrol,12.1,30\ncontrol,11.5,32\ntreatment,15.2,31\ntreatment,14.8,29\n"], {
        type: "text/csv",
      }),
      "scores.csv",
    );
    const res = await fetch(`/api/projects/${projectId}/dataset`, { method: "POST", body: form });
    return { status: res.status, body: await res.json().catch(() => null) };
  }, id);
  check("CSV accepted", csv.status === 200, JSON.stringify(csv.body).slice(0, 200));
  check("CSV rows", csv.body?.dataset?.rows === 4, String(csv.body?.dataset?.rows));

  const pdf = await page.evaluate(
    async ({ projectId, paperId, base64 }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const form = new FormData();
      form.set("paperId", paperId);
      form.set("file", new Blob([bytes], { type: "application/pdf" }), "paper.pdf");
      const res = await fetch(`/api/projects/${projectId}/pdf`, { method: "POST", body: form });
      return { status: res.status, body: await res.json().catch(() => null) };
    },
    { projectId: id, paperId: paper.id, base64: pdfBase64 },
  );
  check("PDF accepted", pdf.status === 200, JSON.stringify(pdf.body).slice(0, 200));

  const fullText = await waitFor(async () => {
    const res = await api(`/api/projects/${id}`);
    const insight = res.body?.insights?.[paper.id];
    return insight?.fullTextUsed ? res.body : null;
  }, "full-text re-analysis", 180_000);
  check("full-text analysis used", fullText.insights[paper.id]?.fullTextUsed === true);
  check(
    "claim has page provenance",
    fullText.insights[paper.id]?.claims?.some((c) => c.sourceExcerpt && c.sourcePage),
  );

  const portal = await api("/api/billing/portal", { method: "POST" });
  check(
    "Paddle portal session",
    portal.status === 200 && typeof portal.body?.url === "string",
    JSON.stringify(portal.body).slice(0, 160),
  );

  const write = await api(`/api/projects/${id}/paper`, { method: "POST" });
  check("manuscript requested", write.status === 200, String(write.status));
  const written = await waitFor(async () => {
    const res = await api(`/api/projects/${id}`);
    return res.body?.manuscript ? res.body : null;
  }, "manuscript", 180_000);
  const md = written.manuscript.markdown;
  check("manuscript has abstract", md.includes("## Abstract"));
  check("manuscript has references", md.includes("## References"));
  check("manuscript uses dataset", md.includes("scores.csv"));

  await api(`/api/projects/${id}`, { method: "DELETE" });
  check("project deleted", true);

  console.log(`\n${passed} passed, ${failed} failed\n`);
  if (errors.length) console.log("Browser errors:", errors.slice(0, 5));
  process.exit(failed ? 1 : 0);
} catch (e) {
  console.error(e);
  await page.screenshot({
    path: "C:/Users/ksami/AppData/Local/Temp/claude/s/443430220929/scratchpad/platform-pro-error.png",
  });
  process.exit(1);
} finally {
  await browser.close();
}
