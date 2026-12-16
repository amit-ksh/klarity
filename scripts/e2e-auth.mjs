/*
 * Amplify Auth E2E — local stack only.
 * Run with `aws amplifygen3 local run` in another terminal:
 *   KLARITY_BASE=http://localhost:4317 npm run test:e2e:auth
 *
 * Creates one throwaway user on the local backend and deletes it afterwards
 * (`aws amplifygen3 local backend user delete --email <email> --yes`).
 */
import { chromium } from "playwright-core";

const base = process.env.KLARITY_BASE ?? "http://localhost:4317";
const executablePath =
  process.env.CHROME_PATH ??
  `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1259\\chrome-win64\\chrome.exe`;

const stamp = Date.now();
const email = process.env.TEST_EMAIL ?? `e2e-auth-${stamp}@example.com`;
const password = process.env.TEST_PASSWORD ?? `Klarity-e2e-${stamp}!`;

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
await page.addInitScript(() => { try { localStorage.setItem("klarity.onboarding.v1", "1"); } catch {} });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});

async function api(path) {
  return page.evaluate(async (path) => {
    const res = await fetch(path);
    return { status: res.status, body: await res.json().catch(() => null) };
  }, path);
}

try {
  console.log(`\nAmplify Auth E2E — ${base}\n`);
  console.log(`  · test user: ${email}`);

  await page.goto(`${base}/sign-up`, { waitUntil: "networkidle" });
  await page.locator('input[name="name"]').fill("Auth E2E");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForFunction(() => location.pathname.startsWith("/projects"), null, {
    timeout: 30_000,
  });
  check("sign-up lands in the workspace", page.url().includes("/projects"), page.url());

  const projects = await api("/api/projects");
  check("projects API authorized after sign-up", projects.status === 200, String(projects.status));

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(2_000);
  check("session survives a reload", page.url().includes("/projects"), page.url());

  await page.goto(`${base}/profile`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2_000);
  const profileText = await page.locator("body").innerText();
  check("profile shows the account email", profileText.includes(email), profileText.slice(0, 200));
  check("profile shows the account name", profileText.includes("Auth E2E"));

  await page.getByRole("button", { name: /^sign out$/i }).first().click();
  await page.waitForFunction(() => location.pathname === "/", null, { timeout: 20_000 });
  check("sign-out returns to the landing page", new URL(page.url()).pathname === "/", page.url());

  await page.goto(`${base}/projects`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1_500);
  check("protected page redirects after sign-out", page.url().includes("/sign-in"), page.url());

  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForFunction(() => location.pathname.startsWith("/projects"), null, {
    timeout: 30_000,
  });
  check("sign-in returns to the requested page", page.url().includes("/projects"), page.url());

  const after = await api("/api/projects");
  check("projects API authorized after sign-in", after.status === 200, String(after.status));

  const consoleErrors = errors.filter(
    (message) => !message.includes("favicon") && !message.includes("Hydration"),
  );
  check("no browser console errors", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
} finally {
  await browser.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
console.log(`\nDelete the test user: aws amplifygen3 local backend user delete --email ${email} --yes\n`);
process.exit(failed ? 1 : 0);
