// Film the app's own 3D Dash, frame by frame and with a transparent background, into dash/.
// Needs a running copy of the app (BASE_URL, default :4317) and a graphics card.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const FPS = 30, WIDTH = 1060;
/** Seconds in film.html where each clip runs, and what Dash does when (ms into the clip). */
export const CLIPS = {
  ask: { from: 42.1, to: 46.9, acts: [[300, "wave", 1900], [2250, "happy", 1300], [3700, "curious", 1500]] },
  end: { from: 49.2, to: 54, acts: [[650, "celebrate", 2000], [2700, "wave", 2600]] },
};

const dir = path.join(import.meta.dirname, "dash");
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });

async function film(name, { from, to, acts }) {
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
  await page.addInitScript(() => {
    // Time only moves when we say so, once frozen. Chance is the same on every run.
    const real = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window);
    const to = document.createElement("canvas");
    let now = null, queue = [], seed = 11;
    performance.now = () => now ?? real();
    window.requestAnimationFrame = (f) => (now === null ? raf((t) => (now === null ? f(t) : queue.push(f))) : queue.push(f));
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    window.__freeze = () => (now = real());
    window.__step = (ms, width) => {
      now += ms;
      const run = queue;
      queue = [];
      run.forEach((f) => f(now));
      // Read the picture before the browser clears it.
      const from = document.querySelector('[aria-label^="Dash, the Klarity"] canvas');
      to.width = width; // also clears it
      to.height = Math.round((width * from.height) / from.width);
      to.getContext("2d").drawImage(from, 0, 0, to.width, to.height);
      return to.toDataURL("image/webp", 0.95);
    };
  });
  await page.goto(process.env.BASE_URL ?? "http://localhost:4317", { waitUntil: "networkidle" });
  await page.addStyleTag({ content: `[aria-label^="Dash, the Klarity"]{width:${WIDTH / 1.95}px!important;max-width:none!important}` });
  await page.waitForFunction(() => document.querySelector('[aria-label^="Dash, the Klarity"] canvas')?.classList.contains("opacity-100"), null, { timeout: 30000 });
  await page.waitForTimeout(6000); // the greeting on the landing page plays first
  await page.evaluate(() => window.__freeze());
  await page.waitForTimeout(200);

  for (let i = 0; i < 45; i++) await page.evaluate((w) => void window.__step(1000 / 30, w), 32); // settle
  const frames = Math.round((to - from) * FPS);
  for (let i = 0; i < frames; i++) {
    const ms = (i * 1000) / FPS;
    for (const [at, activity, duration] of acts) {
      if (at > ms - 1000 / FPS && at <= ms) {
        await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("klarity:dash-activity", { detail })), { activity, duration, priority: 9 });
      }
    }
    const url = await page.evaluate(([ms, w]) => window.__step(ms, w), [1000 / FPS, WIDTH]);
    fs.writeFileSync(path.join(dir, `${name}-${String(i).padStart(3, "0")}.webp`), Buffer.from(url.split(",")[1], "base64"));
  }
  console.log(name, frames, "frames");
  await browser.close();
}

await Promise.all(Object.entries(CLIPS).map(([name, clip]) => film(name, clip)));
