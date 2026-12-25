/*
 * Accessibility scan: every page and workspace tab, in both themes, with axe (WCAG 2.2 A and AA),
 * plus what axe can't see: no control hides under the sticky header. Needs `npm run build` first.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
import { checker, startPeople } from "./lib/people.mjs";

const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const RUN = Date.now().toString(36);
const PORT = Number(process.env.A11Y_E2E_PORT ?? 4381);
const BASE = `http://localhost:${PORT}`;
const { check, crash, finish } = checker();
const people = await startPeople(["owner"], PORT, RUN);
const { call, until } = people;
const executablePath =
  process.env.CHROME_PATH ?? (process.platform === "win32" ? `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1259\\chrome-win64\\chrome.exe` : undefined);
const browser = await chromium.launch(executablePath ? { executablePath, args: (process.env.CHROME_ARGS ?? "--disable-3d-apis").split(" ").filter(Boolean) } : { channel: "chrome", args: ["--disable-3d-apis"] });

/** A finished project with something in every tab. */
async function fullProject() {
  const { body } = await call("owner", "POST", "/api/projects", {
    title: "Accessibility",
    question: "Does chronic microplastic exposure drive neuroinflammation in mammals?",
  });
  const id = body.project.id;
  const P = `/api/projects/${id}`;
  await until("owner", id, (b) => b.project.status === "awaiting-approval", "library");
  await call("owner", "POST", `${P}/approve`, {});
  const { papers } = await until("owner", id, (b) => b.project.status === "ready", "review");
  const rows = Array.from({ length: 12 }, (_, i) => `${i % 2 ? "a" : "b"},${i * 2 + (i % 3)},${i}`).join("\n");
  await call("owner", "POST", `${P}/dataset`, { filename: "scores.csv", text: `group,score,dose\n${rows}` });
  await call("owner", "POST", `${P}/figures`, { kind: "chart", title: "Scores", source: JSON.stringify({ type: "bar", x: "group", y: "score" }) });
  await call("owner", "POST", `${P}/figures`, { kind: "molecule", title: "Ethanol", source: "CCO" });
  await call("owner", "POST", `${P}/paper`, {});
  await until("owner", id, (b) => b.manuscript && b.project.status === "ready", "manuscript");
  await call("owner", "POST", `${P}/notes`, { text: "Check the dose range", kind: "hypothesis" });
  await call("owner", "POST", `${P}/integrity`, {});
  await call("owner", "POST", `${P}/screening`, { paperId: papers[0].id, decision: "exclude", reason: "Wrong population" });
  await call("owner", "POST", `${P}/comments`, { target: "review", body: "Please add the 2023 trial" });
  await call("owner", "POST", `${P}/invites`, { role: "editor", label: "Second reviewer" });
  await call("owner", "POST", `${P}/monitor/check`, {});
  const share = (await call("owner", "POST", `${P}/share`, { permission: "edit" })).body.shareLink;
  return { id, share: share.token };
}

/** Colours still changing (the saved theme is applied after loading) would be measured halfway. */
const settled = (page) =>
  page.evaluate(async () => {
    const running = document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.race([Promise.allSettled(running.map((a) => a.finished)), new Promise((r) => setTimeout(r, 3000))]);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

async function scan(page, name, last = false) {
  await settled(page);
  // Not a script tag, so the pages' own policy stays as it is.
  await page.evaluate(AXE);
  const found = await page.evaluate(async () => {
    const { violations } = await globalThis.axe.run(document, {
      runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
      rules: { region: { enabled: false } },
    });
    return violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => `${n.target.join(" ")} :: ${(n.any[0]?.message ?? n.failureSummary ?? "").slice(0, 160)}`) }));
  });
  const bad = found.filter((v) => ["serious", "critical", "moderate"].includes(v.impact));
  if (bad.length && !last) {
    // A real problem is still there a moment later.
    await page.waitForTimeout(1500);
    return scan(page, name, true);
  }
  check(name, bad.length === 0, bad.map((v) => `${v.id} (${v.impact}) ×${v.nodes.length}`).join(", "));
  if (process.env.A11Y_VERBOSE) for (const v of bad) for (const n of v.nodes.slice(0, 6)) console.log(`        ${v.id}: ${n}`);
}

const TABS = ["library", "explore", "screen", "evidence", "gaps", "review", "memory", "monitor", "data", "figures", "paper", "integrity", "team", "share", "logs"];

async function pass(theme, project) {
  // Reduced motion, so nothing is measured halfway through fading in.
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, reducedMotion: "reduce" });
  await ctx.addInitScript((t) => {
    localStorage.setItem("klarity.onboarding.v1", "1");
    localStorage.setItem("klarity.theme", t);
  }, theme);
  let page = await ctx.newPage();
  const go = async (path) => {
    await page.goto(BASE + path, { waitUntil: "networkidle" });
    if (/^\/(projects|settings|profile)/.test(path)) await page.locator(`[data-theme="${theme}"]`).first().waitFor();
    await page.waitForTimeout(500);
  };
  const pages = [["projects", "/projects"], ["settings", "/settings"], ["profile", "/profile"]];
  if (theme === "dark") pages.unshift(["landing", "/"], ["sign in", "/sign-in"], ["sign up", "/sign-up"], ["reset password", "/reset-password"], ["share page", `/share/${project.share}`]);
  for (const tab of TABS) pages.push([`${tab} tab`, `/projects/${project.id}?tab=${tab}`]);
  for (const [name, path] of pages) {
    for (let attempt = 1; ; attempt++) {
      try {
        await go(path);
        await scan(page, `${theme}: ${name}`);
        break;
      } catch (e) {
        // A test browser short of memory can lose its tab. If the page is to blame it happens again.
        if (attempt === 2 || !/crash/i.test(String(e))) throw e;
        console.log(`        ${theme}: ${name}: the tab crashed, trying once more`);
        page = await ctx.newPage();
      }
    }
  }
  await ctx.close();
}

async function hiddenFocus(project) {
  const page = await browser.newPage({ viewport: { width: 1360, height: 850 }, reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("klarity.onboarding.v1", "1"));
  await page.goto(`${BASE}/projects/${project.id}?tab=paper`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Edit draft" }).click();
  await page.locator("[contenteditable=true]").waitFor();
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  // Walk backwards, which is when focus lands under a sticky header.
  await page.locator("a[href], button").last().focus();
  const hidden = [];
  for (let i = 0; i < 90; i++) {
    await page.keyboard.press("Shift+Tab");
    const covered = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      const points = [[0.5, 0.5], [0.1, 0.2], [0.9, 0.2], [0.1, 0.8], [0.9, 0.8]];
      const seen = points.some(([x, y]) => {
        const at = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
        return at && (el.contains(at) || at.contains(el));
      });
      return seen ? null : `${el.tagName} ${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}`;
    });
    if (covered) hidden.push(covered);
  }
  check("keyboard focus is never hidden", hidden.length === 0, [...new Set(hidden)].join(" | "));
  await page.close();
}

try {
  const project = await fullProject();
  await Promise.all([pass("dark", project), pass("light", project)]);
  await hiddenFocus(project);
} catch (e) {
  crash(e);
} finally {
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
  people.stop();
}
finish();
