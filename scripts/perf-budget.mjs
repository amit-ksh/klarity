/*
 * What pages cost to load, against a budget. Each page is opened with an empty cache on a slowed-down
 * connection and processor (roughly a mid-range laptop on 4G). Needs `npm run build` first.
 */
import { chromium } from "playwright-core";
import { checker, startPeople } from "./lib/people.mjs";

/** Compressed kilobytes of scripts the page waits for. Seconds are only shown, because they depend on the machine. */
const BUDGET = { landing: 270, projects: 290, "review tab": 375, "share page": 265 };
const PORT = 4386;
const { check, crash, finish } = checker();
const people = await startPeople(["owner"], PORT, Date.now().toString(36));
const executablePath =
  process.env.CHROME_PATH ?? (process.platform === "win32" ? `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1259\\chrome-win64\\chrome.exe` : undefined);
const browser = await chromium.launch(executablePath ? { executablePath } : { channel: "chrome" });

async function measure(path) {
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 850 } })).newPage();
  await page.addInitScript(() => {
    localStorage.setItem("klarity.onboarding.v1", "1");
    globalThis.__perf = { lcp: 0, cls: 0, long: 0 };
    new PerformanceObserver((l) => l.getEntries().forEach((e) => { globalThis.__perf.lcp = e.startTime; globalThis.__perf.what = `${e.element?.tagName} ${(e.element?.textContent ?? "").trim().slice(0, 40)}`; })).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => !e.hadRecentInput && (globalThis.__perf.cls += e.value))).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (globalThis.__perf.long += Math.max(0, e.duration - 50)))).observe({ type: "longtask", buffered: true });
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: (9e6 / 8), uploadThroughput: 3e6 / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 3 });
  const requests = new Map();
  cdp.on("Network.responseReceived", (e) => requests.set(e.requestId, { url: e.response.url, type: e.type, bytes: 0 }));
  cdp.on("Network.loadingFinished", (e) => { const r = requests.get(e.requestId); if (r) r.bytes = e.encodedDataLength; });
  await page.goto(`http://localhost:${PORT}${path}`, { waitUntil: "load" });
  const needed = new Set(requests.keys()); // what loads later is not in anyone's way
  await page.waitForTimeout(4000);
  const perf = await page.evaluate(() => globalThis.__perf);
  await page.context().close();
  const all = [...requests.values()];
  const scripts = (r) => r.type === "Script" || /\.js(\?|$)/.test(r.url);
  const first = [...requests].filter(([id, r]) => needed.has(id) && scripts(r)).map(([, r]) => r);
  const kb = (list) => Math.round(list.reduce((n, r) => n + r.bytes, 0) / 1024);
  return {
    js: kb(first),
    later: kb([...requests].filter(([id, r]) => !needed.has(id) && scripts(r)).map(([, r]) => r)),
    total: kb(all),
    lcp: perf.lcp / 1000,
    what: perf.what,
    cls: perf.cls,
    blocked: Math.round(perf.long),
    biggest: all.sort((a, b) => b.bytes - a.bytes).slice(0, 5).map((r) => `${Math.round(r.bytes / 1024)} ${r.url.split("/").pop().slice(0, 40)}`),
  };
}

try {
  const { body } = await people.call("owner", "POST", "/api/projects", { title: "Performance", question: "Does chronic microplastic exposure harm memory in mice?" });
  const id = body.project.id;
  await people.until("owner", id, (b) => b.project.status === "awaiting-approval", "library");
  await people.call("owner", "POST", `/api/projects/${id}/approve`, {});
  await people.until("owner", id, (b) => b.project.status === "ready", "review");
  const { token } = (await people.call("owner", "POST", `/api/projects/${id}/share`, { permission: "comment" })).body.shareLink;
  const pages = { landing: "/", projects: "/projects", "review tab": `/projects/${id}?tab=review`, "share page": `/share/${token}` };
  for (const [name, path] of Object.entries(pages)) {
    const m = await measure(path);
    const b = BUDGET[name];
    check(
      `${name}: ${m.js} KB of scripts, main content after ${m.lcp.toFixed(1)} s`,
      m.js <= b && m.cls < 0.1,
      `budget ${b} KB and layout shift 0.1`,
    );
    console.log(`        ${m.later} KB of scripts later · total ${m.total} KB · layout shift ${m.cls.toFixed(3)} · busy ${m.blocked} ms · main content: ${m.what} · largest: ${m.biggest.join(", ")}`);
  }
} catch (e) {
  crash(e);
} finally {
  await browser.close();
  people.stop();
}
finish();
