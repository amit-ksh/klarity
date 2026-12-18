/* Dash mascot QA — behaviour checks against a running app (KLARITY_RUNTIME=inline KLARITY_FIXTURES=1).
   Covers workflow moods (driven by rewriting only the status of the real project bundle), hover, click,
   assistant open/reply/close, keyboard, touch, mobile layout and reduced motion. Uses system Chrome.
   Usage: BASE_URL=http://localhost:4317 npm run test:e2e:dash [-- <screenshot prefix>] */
import { chromium } from "playwright-core";
import os from "node:os";
import path from "node:path";
const out = process.argv[2] ?? path.join(os.tmpdir(), "klarity-dash-qa");
const BASE = process.env.BASE_URL ?? "http://localhost:4317";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const seed = (ctx) => ctx.addInitScript(() => localStorage.setItem("klarity.onboarding.v1", "1"));
const rigReady = (loc) => loc.locator("canvas.opacity-100").waitFor({ timeout: 60000 });
const ok = (name, pass, note = "") => {
  results.push({ name, pass, note });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${note ? " — " + note : ""}`);
};

async function trackActivities(page) {
  await page.evaluate(() => {
    window.__dashLog = [];
    const seen = new WeakSet();
    const hook = () => {
      document.querySelectorAll("[data-dash-activity]").forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        new MutationObserver(() => window.__dashLog.push({ t: Math.round(performance.now()), a: el.dataset.dashActivity, inLauncher: !!el.closest("button") })).observe(el, { attributes: true, attributeFilter: ["data-dash-activity"] });
      });
    };
    hook();
    setInterval(hook, 500);
  });
}
const log = (page) => page.evaluate(() => window.__dashLog.map((e) => e.a));

// ── Desktop workspace flow ───────────────────────────────────────────────
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await seed(ctx);
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await page.goto(`${BASE}/projects`, { waitUntil: "domcontentloaded" });
  const res = await page.request.post(`${BASE}/api/projects`, {
    data: { title: "Sleep and memory consolidation", question: "How does sleep affect memory consolidation in adults?" },
  });
  const { project } = await res.json();
  ok("create project", !!project?.id, project?.id);
  await page.goto(`${BASE}/projects/${project.id}`, { waitUntil: "domcontentloaded" });
  const launcher = page.locator('button[aria-label="Open Dash assistant"]');
  await launcher.waitFor({ timeout: 30000 });
  await trackActivities(page);
  const launcherDash = launcher.locator("[data-dash-activity]");

  await rigReady(launcher);
  // Drive the real bundle through intermediate statuses (inline runtime finishes inside the API call,
  // so the client never sees them otherwise). Only the status field is rewritten.
  let forced = "analyzing";
  await page.route(`**/api/projects/${project.id}`, async (route) => {
    if (route.request().method() !== "GET" || !forced) return route.continue();
    const r = await route.fetch();
    const body = await r.json();
    body.project.status = forced;
    await route.fulfill({ response: r, json: body });
  });
  const waitAct = async (want, ms = 8000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      if ((await launcherDash.getAttribute("data-dash-activity")) === want) return true;
      await page.waitForTimeout(250);
    }
    return false;
  };
  await page.reload({ waitUntil: "domcontentloaded" });
  await launcher.waitFor();
  await rigReady(launcher);
  await trackActivities(page);
  ok("analyzing → reading mood", await waitAct("reading"));
  await page.waitForTimeout(1800);
  await launcher.screenshot({ path: `${out}-launcher-reading.png` });
  forced = "awaiting-approval";
  ok("analyzing → awaiting-approval → curious", await waitAct("curious", 10000));
  await page.waitForTimeout(1200);
  await launcher.screenshot({ path: `${out}-launcher-awaiting.png` });
  forced = "writing";
  await page.evaluate(() => 0);
  // writing is not polled while awaiting (refetch stops) — invalidate like the approve button does.
  // Real user path: the workspace Approve button (its mutation refreshes the bundle).
  await page.locator("button", { hasText: /approve/i }).first().click({ timeout: 5000 });
  ok("approve → happy then reading", await waitAct("reading", 12000), (await log(page)).join(" → "));
  forced = "ready";
  ok("writing → ready → celebrate", await waitAct("celebrate", 10000));
  await page.waitForTimeout(400);
  await launcher.screenshot({ path: `${out}-launcher-celebrate.png` });
  forced = null;
  await page.unroute(`**/api/projects/${project.id}`);
  ok("returns to idle after celebrate", await waitAct("idle", 8000), (await log(page)).join(" → "));
  await page.waitForTimeout(1500);

  // Failure path: analyzing → failed must show a reassuring "concerned" beat, then settle.
  forced = "analyzing";
  await page.route(`**/api/projects/${project.id}`, async (route) => {
    if (route.request().method() !== "GET" || !forced) return route.continue();
    const r = await route.fetch();
    const body = await r.json();
    body.project.status = forced;
    await route.fulfill({ response: r, json: body });
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await launcher.waitFor();
  await rigReady(launcher);
  await waitAct("reading");
  forced = "failed";
  ok("analyzing → failed → concerned", await waitAct("concerned", 10000));
  await page.waitForTimeout(500);
  await launcher.screenshot({ path: `${out}-launcher-concerned.png` });
  ok("error UI still visible", (await page.getByText(/fail/i).count()) > 0);
  forced = null;
  await page.unroute(`**/api/projects/${project.id}`);
  await page.reload({ waitUntil: "domcontentloaded" });
  await launcher.waitFor();
  await rigReady(launcher);
  await page.waitForTimeout(1500);

  // Hover → curious; click → happy + panel opens.
  await launcher.hover();
  await page.waitForTimeout(700);
  const hoverAct = await launcherDash.getAttribute("data-dash-activity");
  await launcher.screenshot({ path: `${out}-launcher-hover.png` });
  ok("hover acknowledges", ["curious"].includes(hoverAct), hoverAct);
  await launcher.click();
  await page.waitForTimeout(350);
  const clickAct = await page.locator('button[aria-label="Hide Dash assistant"] [data-dash-activity]').getAttribute("data-dash-activity");
  const panelOpen = await page.locator('section[aria-label="Dash assistant"]').isVisible();
  ok("click reacts", ["happy", "wave"].includes(clickAct), clickAct);
  ok("assistant opens", panelOpen);
  await page.waitForTimeout(900);
  await page.locator('section[aria-label="Dash assistant"]').screenshot({ path: `${out}-panel.png` });
  await page.locator('section[aria-label="Dash assistant"] button', { hasText: "What are the gaps?" }).click().catch(() => {});
  await page.waitForTimeout(150);
  const busyAct = await page.locator('section[aria-label="Dash assistant"] header [data-dash-activity]').getAttribute("data-dash-activity");
  await page.waitForTimeout(2500);
  const replies = await page.locator('section[aria-label="Dash assistant"] .whitespace-pre-wrap').count();
  ok("assistant replies", replies >= 2, `messages=${replies} header-activity-while-busy=${busyAct}`);
  await page.locator('button[aria-label="Close Dash assistant"]').click();
  await page.waitForTimeout(300);
  ok("assistant closes", !(await page.locator('section[aria-label="Dash assistant"]').isVisible()));

  // Keyboard: focus + Enter.
  await page.mouse.move(10, 10);
  await page.keyboard.press("Tab");
  await page.locator('button[aria-label="Open Dash assistant"]').focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  ok("keyboard Enter opens", await page.locator('section[aria-label="Dash assistant"]').isVisible());
  await page.keyboard.press("Escape");
  await page.locator('button[aria-label="Close Dash assistant"]').click().catch(() => {});

  // Rapid clicks must not break anything.
  for (let i = 0; i < 6; i++) await page.locator('button[aria-label$="Dash assistant"]').last().click();
  await page.waitForTimeout(400);
  ok("rapid toggles stable", errs.length === 0, errs.slice(0, 2).join(" | "));
  await page.screenshot({ path: `${out}-workspace.png` });
  ok("no console errors (workspace)", errs.length === 0, errs.slice(0, 3).join(" | "));
  await page.request.delete(`${BASE}/api/projects/${project.id}`);
  await ctx.close();
}

// ── Landing: boba frame sequence ───────────────────────────────────────
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  const el = page.locator("main [data-dash-activity]").first();
  await el.waitFor();
  await el.scrollIntoViewIfNeeded();
  await rigReady(el);
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("klarity:dash-activity", { detail: { activity: "boba", priority: 9 } })));
  const t0 = Date.now();
  for (const at of [300, 900, 1500, 2300, 3100, 3700, 4300, 5100]) {
    await page.waitForTimeout(Math.max(0, at - (Date.now() - t0)));
    await el.screenshot({ path: `${out}-boba-${at}.png` });
  }
  await page.waitForTimeout(1500);
  ok("boba returns to idle", (await el.getAttribute("data-dash-activity")) === "idle");
  await page.close();
}

// ── Mobile ───────────────────────────────────────────────────────────────
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await seed(ctx);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  const el = page.locator("main [data-dash-activity]").first();
  await el.waitFor();
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(2500);
  await el.tap();
  await page.waitForTimeout(400);
  ok("touch tap reacts (mobile)", ["happy", "wave"].includes(await el.getAttribute("data-dash-activity")));
  await page.screenshot({ path: `${out}-mobile-landing.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok("no horizontal overflow (mobile)", overflow <= 0, `${overflow}px`);
  await page.goto(`${BASE}/projects`, { waitUntil: "domcontentloaded" });
  await page.locator('button[aria-label="Open Dash assistant"]').waitFor();
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${out}-mobile-projects.png` });
  await page.locator('button[aria-label="Open Dash assistant"]').tap();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}-mobile-panel.png` });
  ok("assistant opens (mobile)", await page.locator('section[aria-label="Dash assistant"]').isVisible());
  await ctx.close();
}

// ── Reduced motion ───────────────────────────────────────────────────────
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await seed(ctx);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  const el = page.locator("main [data-dash-activity]").first();
  await el.waitFor();
  await el.scrollIntoViewIfNeeded();
  await trackActivities(page);
  await page.waitForTimeout(12000);
  const auto = (await log(page)).filter((x) => x !== "idle");
  ok("reduced motion: no autonomous activity in 12s", auto.length === 0, auto.join(","));
  await el.hover();
  await page.waitForTimeout(400);
  ok("reduced motion: hover ignored", (await el.getAttribute("data-dash-activity")) === "idle");
  await el.click();
  await page.waitForTimeout(250);
  const rAct = await el.getAttribute("data-dash-activity");
  await el.screenshot({ path: `${out}-reduced-click.png` });
  ok("reduced motion: click shows static expression", ["happy", "wave"].includes(rAct), rAct);
  await ctx.close();
}

const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
await browser.close();
process.exit(failed ? 1 : 0);
