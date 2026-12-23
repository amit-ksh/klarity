// Drive the real app through the whole flow and record it. Each scene is held at least as long as
// its narration; long waits are recorded in real time and sped up later by assemble.mjs.
// Needs the app on :4317 (fixture mode is fine: KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1) and a second
// server on :4318 in the same folder with another KLARITY_DEMO_USER_ID, for the team and live editing scenes.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const dir = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
const BASE = process.env.BASE_URL ?? "http://localhost:4317";
const MATE = process.env.MATE_URL ?? "http://localhost:4318";
const W = 1360, H = 850, GAP = 0.7;
const scenes = JSON.parse(fs.readFileSync(path.join(dir, "scenes.json"), "utf8"));
const durFile = path.join(dir, "durations.json");
const saved = fs.existsSync(durFile) ? JSON.parse(fs.readFileSync(durFile, "utf8")) : {};
const dur = Object.fromEntries(scenes.map((s) => [s.id, saved[s.id] ?? s.text.split(/\s+/).length / 2.6 + 0.3]));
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
  localStorage.setItem("klarity.onboarding.v1", "1");
  // Visible cursor + click ripple (headless video has no pointer).
  addEventListener("DOMContentLoaded", () => {
    // keep the landing page's own demo video out of the demo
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
const begin = (id, { speedup = false } = {}) => { cur = { id, start: now(), speedup, cuts: [] }; };
/** Do something the video should not show, such as a page load. */
const offscreen = async (fn) => { const from = now(); await fn(); cur.cuts.push([from, now()]); };
const shown = () => now() - cur.start - cur.cuts.reduce((sum, [a, b]) => sum + b - a, 0);
const hold = async (min = 0) => {
  const need = Math.max(cur.speedup ? 0 : target(cur.id), min) - shown();
  if (need > 0) await page.waitForTimeout(need * 1000);
  cur.end = now(); marks.push(cur);
};
/** Wait until `fraction` of the current scene's narration has played. */
const until = async (fraction) => {
  while (shown() < target(cur.id) * fraction) await page.waitForTimeout(100);
};
let mouse = { x: W / 2, y: H / 2 };
const moveTo = async (loc) => {
  await loc.scrollIntoViewIfNeeded();
  let b = await loc.boundingBox();
  // Clear of the sticky header.
  if (b.y < 130 && (await page.evaluate(() => scrollY)) > 0) {
    await smoothScroll(b.y - 260, 400);
    b = await loc.boundingBox();
  }
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y, { steps: 25 }); mouse = { x, y };
  await page.waitForTimeout(250);
};
const click = async (loc) => { await moveTo(loc); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up(); };
const smoothScroll = async (dy, ms = 1500, sel = null) => {
  await page.evaluate(([dy, ms, sel]) => new Promise((r) => {
    const el = sel ? document.querySelector(sel) : null;
    const get = () => (el ? el.scrollTop : scrollY), set = (v) => (el ? (el.scrollTop = v) : scrollTo(0, v));
    const s = get(), t = performance.now();
    const f = (n) => { const k = Math.min(1, (n - t) / ms), e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; set(s + dy * e); k < 1 ? requestAnimationFrame(f) : r(); };
    requestAnimationFrame(f);
  }), [dy, ms, sel]);
};
const api = async (p) => (await fetch(`${BASE}${p}`)).json();
const status = async (id) => (await api(`/api/projects/${id}`)).project.status;
const tab = (name) => page.getByRole("button", { name: new RegExp(`^${name}`) }).first();
const openTab = async (name) => {
  await click(tab(name));
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(700);
};
const toTop = () => page.evaluate(() => scrollTo(0, 0));
const closeSheet = async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(400); };

const send = (base, p, body) =>
  fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify(body ?? {}) }).then((r) => r.json());

/* before recording: a second, finished project, so Dash has more than one to search */
{
  const { project } = await send(BASE, "/api/projects", {
    title: "RAG & citation accuracy",
    question: "How does retrieval-augmented generation affect factual accuracy in academic writing?",
  });
  const until = async (want) => { for (let i = 0; i < 120 && (await status(project.id)) !== want; i++) await new Promise((r) => setTimeout(r, 500)); };
  await until("awaiting-approval");
  await send(BASE, `/api/projects/${project.id}/approve`);
  await until("ready");
}

/* 1 intro: the landing hero plays its reveal */
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await page.mouse.move(mouse.x, mouse.y);
begin("s01-intro");
await page.waitForTimeout(3600);
await moveTo(page.getByRole("link", { name: "Start a review" }).first());
await hold();

/* 2 ask */
begin("s02-ask");
await click(page.getByRole("link", { name: "Start a review" }).first());
await offscreen(async () => {
  await page.waitForURL("**/projects");
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
});
const name = page.getByPlaceholder("Microplastics & neuroinflammation");
const question = page.getByPlaceholder(/Does chronic microplastic exposure/);
await click(name);
await name.pressSequentially("Microplastics & neuroinflammation", { delay: 26 });
await click(question);
await question.pressSequentially("Does chronic microplastic exposure drive neuroinflammation in mammalian models?", { delay: 20 });
await page.waitForTimeout(300);
await click(page.getByRole("button", { name: "Start research" }));
await page.waitForURL(/\/projects\/p_/);
const id = page.url().match(/projects\/(p_[a-z0-9]+)/)[1];
await page.waitForLoadState("networkidle");
await hold();

/* 3 library fills in (real time, sped up if slow) */
begin("s03-library", { speedup: true });
for (let i = 0; i < 400 && (await status(id)) !== "awaiting-approval"; i++) await page.waitForTimeout(1000);
await offscreen(async () => { await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(800); });
await smoothScroll(700, 2600);
await page.waitForTimeout(800);
await hold(target("s03-library"));

/* 4 approve */
begin("s04-approve");
await smoothScroll(-5000, 1200);
const approveBtn = page.getByRole("button", { name: "Approve library" });
await approveBtn.waitFor({ timeout: 30000 });
await moveTo(approveBtn);
await until(0.6);
await click(approveBtn);
await page.waitForTimeout(700);
await offscreen(async () => {
  for (let i = 0; i < 300 && (await status(id)) !== "ready"; i++) await page.waitForTimeout(1000);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(800);
});
await hold();

/* 5 screen */
begin("s05-screen");
await openTab("Screen");
const inc = page.getByRole("button", { name: "Include", exact: true });
await click(inc.nth(0));
await page.waitForTimeout(400);
await click(inc.nth(1));
await page.waitForTimeout(400);
await click(page.getByRole("button", { name: "Exclude", exact: true }).nth(2));
const reason = page.locator("select").nth(2);
const opt = await reason.evaluate((s) => [...s.options].find((o) => /population/i.test(o.text))?.value);
if (opt) { await moveTo(reason); await reason.selectOption(opt); }
await page.waitForTimeout(500);
await click(page.getByRole("button", { name: "Maybe", exact: true }).nth(3));
await until(0.7);
await toTop();
await click(page.getByRole("button", { name: "Add PRISMA flow as figure" }));
await hold();

/* 6 evidence */
begin("s06-evidence");
await toTop();
await openTab("Evidence");
await smoothScroll(420, 1800);
await click(page.getByRole("button", { name: "Verify" }).first());
await until(0.85);
await closeSheet();
await hold();

/* 7 gaps */
begin("s07-gaps");
await toTop();
await openTab("Gaps");
await smoothScroll(520, Math.max(1500, target("s07-gaps") * 1000 - 2500));
await hold();

/* 8 review: a citation opens its source */
begin("s08-review");
await toTop();
await openTab("Review");
await smoothScroll(260, 1400);
await until(0.45);
await click(page.getByRole("button", { name: /^Open source \d+/ }).nth(2));
await hold();
await closeSheet();

/* 9 paper */
begin("n09-paper");
await toTop();
await openTab("Paper");
await click(page.getByRole("button", { name: "Draft full paper" }));
await page.getByText("Full paper draft").first().waitFor({ timeout: 120000 }).catch(() => {});
await page.waitForTimeout(700);
await until(0.45);
const style = page.getByRole("combobox", { name: "Citation style" });
await moveTo(style);
const apa = await style.evaluate((s) => [...s.options].find((o) => /apa/i.test(o.text))?.value);
if (apa) await style.selectOption(apa);
await page.waitForTimeout(600);
await moveTo(page.getByRole("button", { name: "Export DOCX" }));
await until(0.72);
await smoothScroll(620, 1600);
await hold();

/* 10 figures: insert the PRISMA flow into the draft */
begin("n10-figures");
await toTop();
await click(page.getByRole("button", { name: "Edit draft" }));
const draft = page.locator("[contenteditable=true][aria-label='Manuscript draft']");
await draft.waitFor();
await click(draft.locator("p").nth(1));
await page.keyboard.press("End");
await click(page.getByRole("button", { name: "+ Insert" }));
await page.waitForTimeout(700);
await click(page.getByRole("dialog", { name: "Insert into draft" }).getByRole("button", { name: /PRISMA/i }).first());
await page.waitForTimeout(900);
await until(0.75);
await click(page.getByRole("button", { name: "Save draft" }));
await page.waitForTimeout(900);
await hold();

/* 11 team: invite an editor, who joins from their own account */
begin("n11-team");
await toTop();
await openTab("Team");
const who = page.getByPlaceholder("e.g. Second reviewer");
await click(who);
await who.pressSequentially("Ben, second reviewer", { delay: 35 });
const role = page.getByRole("combobox", { name: "Invite role" });
await moveTo(role);
await role.selectOption("editor");
await click(page.getByRole("button", { name: "Create invite link" }));
await page.getByRole("list", { name: "Open invites" }).waitFor();
const { invites } = await api(`/api/projects/${id}/invites`);
await send(MATE, `/api/invites/${invites[0].token}`);
await page.waitForTimeout(900);
await offscreen(async () => {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  if (!(await page.getByRole("list", { name: "Team members" }).isVisible())) await tab("Team").click();
  await page.waitForTimeout(500);
});
await moveTo(page.getByRole("combobox", { name: /^Role for/ }));
await hold();

/* 12 live: the co-author types in their own browser, off screen */
const mateCtx = await browser.newContext({ viewport: { width: W, height: H } });
await mateCtx.addInitScript(() => localStorage.setItem("klarity.onboarding.v1", "1"));
const mate = await mateCtx.newPage();
await mate.goto(`${MATE}/projects/${id}`, { waitUntil: "networkidle" });
await mate.getByRole("button", { name: /^Paper/ }).first().click();
await mate.getByRole("button", { name: "Edit draft" }).click();
const mateDraft = mate.locator("[contenteditable=true][aria-label='Manuscript draft']");
await mateDraft.waitFor();
begin("n12-live");
await openTab("Paper");
await click(page.getByRole("button", { name: "Edit draft" }));
await draft.waitFor();
await draft.locator("p").nth(1).scrollIntoViewIfNeeded();
const last = mateDraft.locator("p").nth(1);
const size = await last.boundingBox();
await last.click({ position: { x: size.width - 4, y: size.height - 6 } }); // the last line, not the first
await mate.keyboard.press("End");
await mateDraft.pressSequentially(" Doses differ widely, so we compare them by concentration.", { delay: 40 });
await page.waitForTimeout(700);
await click(page.getByRole("button", { name: "Done" }));
await click(page.getByRole("button", { name: "History", exact: true }));
await page.getByRole("list", { name: "Versions" }).waitFor();
await moveTo(page.getByRole("button", { name: "Compare" }).first());
await page.waitForTimeout(1800);
await hold();
await mateCtx.close();

/* 12 share: create a comment link, then select a passage on it and comment */
begin("s12-share");
await toTop();
await openTab("Share");
const access = page.getByRole("combobox", { name: "New link access" });
const commentOpt = await access.evaluate((s) => [...s.options].find((o) => /comment/i.test(o.text))?.value);
await moveTo(access);
if (commentOpt) await access.selectOption(commentOpt);
await click(page.getByRole("button", { name: "Create share link" }));
const urlBox = page.getByRole("textbox", { name: "Share link URL" }).first();
await urlBox.waitFor({ timeout: 15000 });
await moveTo(urlBox);
const shareUrl = await urlBox.inputValue();
await page.waitForTimeout(700);
await offscreen(async () => {
  await page.goto(shareUrl.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
});
const para = page.locator("#share-main [data-comment-target='review'] p").first();
await moveTo(para);
const pb = await para.boundingBox();
await page.mouse.move(pb.x + 4, pb.y + 10, { steps: 8 });
await page.evaluate(() => {
  const p = document.querySelector("#share-main [data-comment-target='review'] p");
  const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  const t = walker.nextNode();
  const r = document.createRange();
  r.setStart(t, 0); r.setEnd(t, Math.min(70, t.length));
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
});
await page.mouse.move(pb.x + Math.min(pb.width, 520), pb.y + 10, { steps: 20 });
const cbtn = page.getByRole("button", { name: "💬 Comment" });
await cbtn.waitFor({ timeout: 5000 });
await click(cbtn);
const nameBox = page.locator("aside input[aria-label='Your name']").first();
await click(nameBox);
await nameBox.pressSequentially("Supervisor", { delay: 30 });
const body = page.locator("aside textarea[aria-label='Comment']").first();
await click(body);
await body.pressSequentially("Add the 2023 meta-analysis here?", { delay: 28 });
await click(page.locator("aside").getByRole("button", { name: "Post comment" }).first());
await hold();

/* 13 monitor */
await page.goto(`${BASE}/projects/${id}`, { waitUntil: "networkidle" });
await page.waitForTimeout(800);
begin("s13-monitor");
await openTab("Monitor");
await click(page.getByRole("button", { name: "Check now" }));
await page.waitForTimeout(1500);
await hold();

/* 14 Dash answers across every project */
await page.goto(`${BASE}/projects`, { waitUntil: "networkidle" });
begin("n15-dash");
await click(page.getByRole("button", { name: "Open Dash assistant" }));
await page.waitForTimeout(500);
const ask = page.getByPlaceholder(/Ask Dash or give a command/);
await click(ask);
await ask.pressSequentially("which papers studied citation accuracy?", { delay: 38 });
await page.keyboard.press("Enter");
await page.getByRole("list", { name: "Sources" }).first().waitFor({ timeout: 30000 }).catch(() => {});
await page.waitForTimeout(600);
await hold();

/* 15 outro */
await page.goto(BASE + "/", { waitUntil: "networkidle" });
begin("s14-outro");
await page.waitForTimeout(500);
await hold();

await ctx.close();
const video = fs.readdirSync(rawDir).find((f) => f.endsWith(".webm"));
fs.writeFileSync(path.join(dir, "marks.json"), JSON.stringify({ video: path.join(rawDir, video), project: id, marks, target: Object.fromEntries(scenes.map((s) => [s.id, target(s.id)])) }, null, 1));
await browser.close();
console.log(marks.map((m) => `${m.id} ${m.start.toFixed(1)}→${m.end.toFixed(1)} (${(m.end - m.start).toFixed(1)}s${m.speedup ? ", sped" : ""})`).join("\n"));
