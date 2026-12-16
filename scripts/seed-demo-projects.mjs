/*
 * Seed demo research projects on a deployed Klarity app.
 * Usage: KLARITY_BASE=https://... TEST_EMAIL=... TEST_PASSWORD=... node scripts/seed-demo-projects.mjs
 */
import { chromium } from "playwright-core";

const base = process.env.KLARITY_BASE ?? "https://klarity-oam9t2.amplify.app";
const email = process.env.TEST_EMAIL;
const password = process.env.TEST_PASSWORD;
if (!email || !password) {
  console.error("TEST_EMAIL and TEST_PASSWORD are required");
  process.exit(1);
}

const questions = [
  {
    title: "RAG and citation accuracy",
    question:
      "How does retrieval-augmented generation affect factual accuracy and citation quality in academic writing?",
  },
  {
    title: "Sleep and working memory",
    question:
      "What is the effect of sleep deprivation on working memory and academic performance in university students?",
  },
  {
    title: "Spaced repetition vs rereading",
    question:
      "How effective are spaced repetition and active recall compared with passive rereading for long-term learning?",
  },
];

const executablePath =
  process.env.CHROME_PATH ??
  `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1259\\chrome-win64\\chrome.exe`;

const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
await page.addInitScript(() => { try { localStorage.setItem("klarity.onboarding.v1", "1"); } catch {} });

async function api(path, init) {
  return page.evaluate(
    async ({ path, init }) => {
      const res = await fetch(path, init);
      const body = await res.json().catch(() => null);
      return { status: res.status, body };
    },
    { path, init },
  );
}

async function waitFor(fn, label, timeout = 300_000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await fn();
    if (value) return value;
    await page.waitForTimeout(3_000);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

try {
  await page.goto(`${base}/sign-in`, { waitUntil: "networkidle" });
  await page.locator('input[name="email"]').first().fill(email);
  await page.locator('input[name="password"]').first().fill(password);
  await page.getByRole("button", { name: /^sign in$/i }).first().click();
  await page.waitForFunction(() => !location.pathname.startsWith("/sign-in"), null, {
    timeout: 30_000,
  });

  const billing = await api("/api/billing");
  console.log(`signed in as ${email} — plan: ${billing.body?.plan}`);

  for (const item of questions) {
    const created = await api("/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(item),
    });
    if (created.status !== 201 && created.status !== 200) {
      console.error(`failed to create "${item.title}":`, created.status, JSON.stringify(created.body));
      continue;
    }
    const id = created.body.project?.id;
    console.log(`created ${id} — ${item.title}`);

    const discovered = await waitFor(async () => {
      const { body } = await api(`/api/projects/${id}`);
      return body?.project?.status === "awaiting-approval" ? body : null;
    }, `discovery for ${item.title}`);
    console.log(`  papers: ${discovered.papers?.length ?? 0}`);

    await api(`/api/projects/${id}/approve`, { method: "POST" });

    const ready = await waitFor(async () => {
      const { body } = await api(`/api/projects/${id}`);
      return body?.project?.status === "ready" ? body : null;
    }, `synthesis for ${item.title}`);
    console.log(
      `  ready — papers: ${ready.papers?.length ?? 0}, themes: ${ready.graph?.themes?.length ?? 0}, gaps: ${ready.gaps?.length ?? 0}`,
    );
  }
} finally {
  await browser.close();
}
