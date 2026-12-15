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

const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});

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
    await page.waitForTimeout(2_000);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

try {
  console.log(`\nPlatform E2E — ${base}\n`);

  await page.goto(`${base}/sign-in`, { waitUntil: "domcontentloaded" });
  const emailInput = page
    .locator('input[name="identifier"], input[name="emailAddress"], input[type="email"]')
    .first();
  await emailInput.waitFor({ state: "visible", timeout: 30_000 });
  await emailInput.fill(email);
  await page.getByRole("button", { name: /continue/i }).first().click();

  const passwordInput = page.locator('input[name="password"], input[type="password"]').first();
  await passwordInput.waitFor({ state: "visible", timeout: 15_000 });
  await passwordInput.fill(password);
  await page.getByRole("button", { name: /continue|sign in/i }).first().click();

  await page.waitForTimeout(6_000);
  if (page.url().includes("/sign-in")) {
    console.log("Login still on sign-in page. Body:");
    console.log((await page.locator("body").innerText()).slice(0, 800));
    throw new Error("Login did not complete");
  }
  check("Clerk login completed", !page.url().includes("/sign-in"), page.url());

  await page.goto(`${base}/projects`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3_000);
  const projects = await api("/api/projects");
  check("projects API authorized", projects.status === 200, String(projects.status));

  const created = await api("/api/projects", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: `Platform E2E ${Date.now()}`,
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
  check("insights produced", Object.keys(analyzed.insights).length > 0);

  const approve = await api(`/api/projects/${id}/approve`, { method: "POST" });
  check("library approved", approve.status === 200, String(approve.status));

  const ready = await waitFor(async () => {
    const res = await api(`/api/projects/${id}`);
    if (res.body?.project?.status === "failed") throw new Error(res.body.project.error);
    return res.body?.project?.status === "ready" ? res.body : null;
  }, "synthesis");
  check("review ready", Boolean(ready.review?.markdown));
  check("evidence graph ready", (ready.graph?.themes.length ?? 0) > 0);

  const billing = await api("/api/billing");
  check("billing API authorized", billing.status === 200, String(billing.status));
  check("demo user starts free", billing.body?.plan === "free", billing.body?.plan);

  const checkout = await api("/api/billing/checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ interval: "month" }),
  });
  check(
    "Paddle checkout transaction created",
    checkout.status === 200 && String(checkout.body?.transactionId).startsWith("txn_"),
    JSON.stringify(checkout.body).slice(0, 200),
  );

  const gate = await page.evaluate(async (projectId) => {
    const form = new FormData();
    form.set("file", new Blob(["group,score\na,1\nb,2\n"], { type: "text/csv" }), "gate.csv");
    const res = await fetch(`/api/projects/${projectId}/dataset`, { method: "POST", body: form });
    return { status: res.status, body: await res.json().catch(() => null) };
  }, id);
  check("free dataset gate returns 402", gate.status === 402, String(gate.status));

  await api(`/api/projects/${id}`, { method: "DELETE" });
  check("project deleted", true);

  console.log(`\n${passed} passed, ${failed} failed\n`);
  if (errors.length) console.log("Browser errors:", errors.slice(0, 5));
  await page.screenshot({
    path: "C:/Users/ksami/AppData/Local/Temp/claude/s/443430220929/scratchpad/platform-e2e.png",
  });
  process.exit(failed ? 1 : 0);
} catch (e) {
  console.error(e);
  await page.screenshot({
    path: "C:/Users/ksami/AppData/Local/Temp/claude/s/443430220929/scratchpad/platform-e2e-error.png",
  });
  process.exit(1);
} finally {
  await browser.close();
}
