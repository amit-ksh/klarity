/*
 * Public deployed smoke — no signed-in session required.
 * BASE_URL=https://<url> npm run test:e2e:deployed:smoke
 */
const BASE = process.env.BASE_URL;
if (!BASE) {
  console.error("BASE_URL is required");
  process.exit(1);
}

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

async function req(path, init) {
  const res = await fetch(BASE + path, init);
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { res, body };
}

async function main() {
  console.log(`\nDeployed smoke — ${BASE}\n`);

  const health = await req("/api/health", { headers: { "x-health-key": process.env.HEALTH_KEY ?? "" } });
  check("health 200", health.res.status === 200 && health.body.ok === true);
  check("server details need the key", (await req("/api/health")).body.storage === undefined);
  check("API responses are sandboxed", /(^|; )sandbox(;|$)/.test(health.res.headers.get("content-security-policy") ?? ""));
  // Set HEALTH_KEY to the deployment's value to check how it is configured.
  if (process.env.HEALTH_KEY) {
    check("storage dynamodb", health.body.storage === "dynamodb", health.body.storage);
    check("runtime inngest", health.body.runtime === "inngest", health.body.runtime);
    check("fixtures off", health.body.fixtures === false, String(health.body.fixtures));
    check("auth configured", health.body.auth === true, String(health.body.auth));
    check("billing configured", health.body.billing === true, String(health.body.billing));
  }

  const home = await fetch(BASE + "/");
  const csp = home.headers.get("content-security-policy") ?? "";
  check("home 200", home.status === 200, String(home.status));
  check("CSP frame-ancestors", csp.includes("frame-ancestors 'none'"));
  check("CSP backend", csp.includes("connect-src") && !csp.includes("clerk.accounts.dev"));
  check("CSP Paddle", csp.includes("paddle.com"));
  check("nosniff", home.headers.get("x-content-type-options") === "nosniff");

  const projects = await fetch(BASE + "/projects", { redirect: "manual" });
  const location = projects.headers.get("location") ?? "";
  // A cookie-less client is redirected to the same-origin sign-in page.
  const browserRedirect = projects.status === 307 && location.startsWith("/sign-in");
  check("projects requires auth", browserRedirect, String(projects.status));
  check("sign-in redirect is same-origin", browserRedirect, location);

  const signIn = await fetch(BASE + "/sign-in");
  check("sign-in page 200", signIn.status === 200, String(signIn.status));

  const apiProjects = await req("/api/projects");
  check("projects API requires auth", apiProjects.res.status === 401, String(apiProjects.res.status));

  const apiBilling = await req("/api/billing");
  check("billing API requires auth", apiBilling.res.status === 401, String(apiBilling.res.status));

  const webhookMissing = await req("/api/billing/webhook", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  check("webhook is public but rejects unsigned", webhookMissing.res.status === 400, String(webhookMissing.res.status));

  const webhookBad = await req("/api/billing/webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "paddle-signature": "ts=1;h1=deadbeef" },
    body: JSON.stringify({ event_type: "subscription.created" }),
  });
  check("webhook rejects bad signature", webhookBad.res.status >= 400, String(webhookBad.res.status));

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
