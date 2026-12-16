// Drive the real app and record it. Each scene is held at least as long as its narration;
// long waits (analysis, synthesis) are recorded in real time and sped up later by assemble.mjs.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const dir = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
const BASE = process.env.BASE_URL ?? "http://localhost:4317";
const W = 1600, H = 1000, GAP = 0.7;
const scenes = JSON.parse(fs.readFileSync(path.join(dir, "scenes.json"), "utf8"));
const durFile = path.join(dir, "durations.json");
const dur = fs.existsSync(durFile)
  ? JSON.parse(fs.readFileSync(durFile, "utf8"))
  : Object.fromEntries(scenes.map((s) => [s.id, s.text.split(/\s+/).length / 2.6 + 0.3]));
const target = (id) => dur[id] + GAP;

const rawDir = path.join(dir, "raw");
fs.rmSync(rawDir, { recursive: true, force: true });
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({
  viewport: { width: W, height: H },
  recordVideo: { dir: rawDir, size: { width: W, height: H } },
});
await ctx.addInitScript(() => {
  localStorage.setItem("klarity.rail.collapsed", "1");
  // Visible cursor + click ripple (headless video has no pointer).
  addEventListener("DOMContentLoaded", () => {
    // keep the landing page's own demo section out of the demo
    document.head.appendChild(Object.assign(document.createElement("style"), { textContent: "#demo{display:none!important}" }));
    const c = document.createElement("div");
    c.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;width:22px;height:22px;left:-50px;top:-50px;transition:transform .08s";
    c.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2l16 9-7 2-3 7z" fill="#fff" stroke="#111" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    addEventListener("mousemove", (e) => { c.style.left = e.clientX - 3 + "px"; c.style.top = e.clientY - 2 + "px"; }, true);
    addEventListener("mousedown", (e) => {
      c.style.transform = "scale(.8)";
      const r = document.createElement("div");
      r.style.cssText = `position:fixed;z-index:2147483646;pointer-events:none;left:${e.clientX - 18}px;top:${e.clientY - 18}px;width:36px;height:36px;border-radius:50%;border:2px solid #ff3ea5;opacity:.9;transition:all .45s ease-out`;
      document.body.appendChild(r);
      requestAnimationFrame(() => { r.style.transform = "scale(1.8)"; r.style.opacity = "0"; });
      setTimeout(() => r.remove(), 500);
    }, true);
    addEventListener("mouseup", () => (c.style.transform = ""), true);
  });
});
const page = await ctx.newPage();
const T0 = Date.now();
const now = () => (Date.now() - T0) / 1000;
const marks = [];
let cur;
const begin = (id, { speedup = false } = {}) => { cur = { id, start: now(), speedup }; };
const hold = async (min = 0) => {
  const need = Math.max(cur.speedup ? 0 : target(cur.id), min) - (now() - cur.start);
  if (need > 0) await page.waitForTimeout(need * 1000);
  cur.end = now(); marks.push(cur);
};
let mouse = { x: W / 2, y: H / 2 };
const moveTo = async (loc) => {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y, { steps: 25 }); mouse = { x, y };
  await page.waitForTimeout(250);
};
const click = async (loc) => { await moveTo(loc); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up(); };
const smoothScroll = async (dy, ms = 1500) => {
  await page.evaluate(([dy, ms]) => new Promise((r) => {
    const s = scrollY, t = performance.now();
    const f = (n) => { const k = Math.min(1, (n - t) / ms), e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; scrollTo(0, s + dy * e); k < 1 ? requestAnimationFrame(f) : r(); };
    requestAnimationFrame(f);
  }), [dy, ms]);
};
const status = async (id) => (await (await fetch(`${BASE}/api/projects/${id}`)).json()).project.status;
const tab = (name) => page.getByRole("button", { name: new RegExp(`^${name}`) }).first();

// clear old demo projects so the free-plan cap allows a new one
for (const p of (await (await fetch(`${BASE}/api/projects`)).json()).projects ?? [])
  await fetch(`${BASE}/api/projects/${p.id}`, { method: "DELETE" });

/* 1 intro */
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await page.mouse.move(mouse.x, mouse.y);
begin("01-intro");
await page.waitForTimeout(1800);
await smoothScroll(620, 2200);
await page.waitForTimeout(900);
await smoothScroll(-620, 1600);
await moveTo(page.getByRole("link", { name: "Start a research project" }));
await hold();

/* 2 ask */
begin("02-ask");
await click(page.getByRole("link", { name: "Start a research project" }));
await page.waitForURL("**/projects");
await page.waitForLoadState("networkidle");
const name = page.locator("input").first(), question = page.locator("textarea").first();
await click(name);
await name.pressSequentially("Microplastics & neuroinflammation", { delay: 28 });
await click(question);
await question.pressSequentially("Does chronic microplastic exposure drive neuroinflammation in mammalian models?", { delay: 22 });
await page.waitForTimeout(300);
await click(page.getByRole("button", { name: "Start research" }));
await page.waitForURL(/\/projects\/p_/);
const id = page.url().match(/projects\/(p_[a-z0-9]+)/)[1];
await page.waitForTimeout(1200);
await hold();

/* 3 analyse — real time, sped up later */
begin("03-analyse", { speedup: true });
await page.getByText("Library", { exact: true }).last().waitFor({ timeout: 60000 }).catch(() => {});
for (let i = 0; i < 400 && (await status(id)) !== "awaiting-approval"; i++) {
  if (i === 6) await smoothScroll(900, 2500); // show the library list filling in
  await page.waitForTimeout(1000);
}
await page.waitForTimeout(1500);
await hold();

/* 4 approve */
begin("04-approve");
await smoothScroll(-5000, 1500);
const approveBtn = page.getByRole("button", { name: "Approve library" });
await approveBtn.waitFor({ timeout: 30000 });
await moveTo(approveBtn);
const holdUntil = cur.start + target("04-approve") - 1.2;
while (now() < holdUntil) await page.waitForTimeout(100);
await click(approveBtn);
await hold();

/* 5 synth — pipeline trace, sped up */
begin("05-synth", { speedup: true });
await click(tab("Pipeline"));
await approveBtn.waitFor({ state: "detached", timeout: 30000 }).catch(() => {});
for (let i = 0; i < 600 && (await status(id)) !== "ready"; i++) await page.waitForTimeout(1000);
// the monitor starts just after the review: wait so the Monitor scene shows it running
for (let i = 0; i < 60 && !(await (await fetch(`${BASE}/api/projects/${id}`)).json()).monitor; i++) await page.waitForTimeout(1000);
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(1500);
await hold(Math.min(8, target("05-synth")));

/* 6..9 tabs */
for (const [sid, t, scroll] of [["06-evidence", "Evidence", 520], ["07-gaps", "Gaps", 380], ["08-review", "Review", 700], ["09-monitor", "Monitor", 300]]) {
  begin(sid);
  await click(tab(t));
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(900);
  await smoothScroll(scroll, Math.max(1500, target(sid) * 1000 - 3500));
  await hold();
  await smoothScroll(-5000, 10);
}

/* 10 outro */
await page.goto(BASE + "/", { waitUntil: "networkidle" });
begin("10-outro");
await page.waitForTimeout(400);
await hold();

await ctx.close();
const video = fs.readdirSync(rawDir).find((f) => f.endsWith(".webm"));
fs.writeFileSync(path.join(dir, "marks.json"), JSON.stringify({ video: path.join(rawDir, video), project: id, marks, target: Object.fromEntries(scenes.map((s) => [s.id, target(s.id)])) }, null, 1));
await browser.close();
console.log(marks.map((m) => `${m.id} ${m.start.toFixed(1)}→${m.end.toFixed(1)} (${(m.end - m.start).toFixed(1)}s${m.speedup ? ", sped" : ""})`).join("\n"));
