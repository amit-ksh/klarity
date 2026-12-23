// Draw film.html frame by frame. Usage: node render.mjs            all frames into frames/
//                                         node render.mjs 5 12.5    only these seconds, into out/
//                                         FROM=42 node render.mjs   redraw the frames from there on
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const dir = import.meta.dirname, FPS = 30;
const stills = process.argv.slice(2).map(Number);
const target = path.join(dir, stills.length ? "out" : "frames");
const FROM = Number(process.env.FROM ?? 0);
if (!stills.length && !FROM) fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--allow-file-access-from-files"] });
const open = async () => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on("pageerror", (e) => { console.error(e); process.exitCode = 1; });
  await page.goto(pathToFileURL(path.join(dir, "film.html")).href);
  await page.evaluate(() => window.ready);
  return page;
};
const first = await open();
const total = await first.evaluate(() => window.DURATION);
const jobs = stills.length
  ? stills.map((t) => [t, `still-${t}.jpg`])
  : Array.from({ length: Math.round(total * FPS) }, (_, i) => [i / FPS, `${String(i).padStart(5, "0")}.jpg`]).filter(([t]) => t >= FROM);
const work = async (page) => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    await page.evaluate((t) => window.seek(t), job[0]);
    await page.screenshot({ path: path.join(target, job[1]), type: "jpeg", quality: 94 });
  }
};
const others = stills.length ? [] : await Promise.all(Array.from({ length: Math.min(7, os.cpus().length - 2) }, open));
await Promise.all([first, ...others].map(work));
await browser.close();
console.log(`${stills.length || Math.round((total - FROM) * FPS)} frames, ${total}s`);
