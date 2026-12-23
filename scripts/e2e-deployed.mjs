/*
 * Deployed E2E — run against the public CloudFront URL.
 *
 *   BASE_URL=https://<url> npm run test:e2e:deployed
 *
 * Creates a real project, waits for the durable pipeline, approves it, checks
 * the review, then deletes it. If the project stays "queued", the Inngest Cloud
 * app has not been synced yet.
 */
const BASE = process.env.BASE_URL;
if (!BASE) {
  console.error("BASE_URL is required, e.g. BASE_URL=https://xxx.cloudfront.net npm run test:e2e:deployed");
  process.exit(1);
}

let passed = 0;
let failed = 0;
const check = (name, cond, detail = "") => {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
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

const post = (path, data) =>
  req(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
const del = (path) => req(path, { method: "DELETE" });

async function waitFor(fn, { timeout = 300000, interval = 2000, label = "condition" } = {}) {
  const start = Date.now();
  let lastStatus = "";
  while (Date.now() - start < timeout) {
    const v = await fn();
    if (v) return v;
    const now = Math.floor((Date.now() - start) / 1000);
    if (now % 10 === 0) console.log(`        waiting for ${label}… ${now}s`);
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error(`timed out waiting for ${label} (last status: ${lastStatus})`);
}

async function main() {
  console.log(`\nDeployed E2E — ${BASE}\n`);

  const health = await req("/api/health", { headers: { "x-health-key": process.env.HEALTH_KEY ?? "" } });
  check("health ok", health.res.status === 200 && health.body.ok === true);
  if (process.env.HEALTH_KEY) {
    check("storage is dynamodb", health.body.storage === "dynamodb", health.body.storage);
    check("llm configured", health.body.llm === true);
    check("runtime is inngest", health.body.runtime === "inngest", health.body.runtime);
  }

  const home = await fetch(BASE + "/");
  check(
    "security headers present",
    home.headers.get("x-content-type-options") === "nosniff" &&
      (home.headers.get("content-security-policy") ?? "").includes("frame-ancestors 'none'"),
  );

  const cross = await fetch(BASE + "/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
    body: JSON.stringify({
      title: "Cross-origin probe",
      question: "This request should be rejected by the same-origin guard.",
    }),
  });
  check("cross-origin POST blocked", cross.status === 403, String(cross.status));

  const created = await post("/api/projects", {
    title: "Deployed smoke",
    question: "Does chronic microplastic exposure drive neuroinflammation in mammals?",
  });
  check("project created", created.res.status === 201, `${created.res.status} ${JSON.stringify(created.body)}`);
  const id = created.body.project?.id;
  check("runtime is inngest (event accepted)", created.body.project?.runtime === "inngest", created.body.project?.runtime);

  const analyzed = await waitFor(
    async () => {
      const { body } = await req(`/api/projects/${id}`);
      if (body?.project?.status === "failed") throw new Error(`pipeline failed: ${body.project.error}`);
      return body?.project?.status === "awaiting-approval" ? body : null;
    },
    { label: "library analysis" },
  );
  check("papers discovered", analyzed.papers.length >= 3, String(analyzed.papers.length));
  const insightCount = Object.keys(analyzed.insights).length;
  check(
    "most papers analysed",
    insightCount >= analyzed.papers.length - 2,
    `${insightCount}/${analyzed.papers.length}`,
  );
  const engines = Object.values(analyzed.insights).map((i) => i.engine);
  check("LLM produced most insights", engines.filter((e) => e === "llm").length >= engines.length - 2, JSON.stringify(engines));

  const approve = await post(`/api/projects/${id}/approve`);
  check("approve accepted", approve.res.status === 200, String(approve.res.status));

  const ready = await waitFor(
    async () => {
      const { body } = await req(`/api/projects/${id}`);
      if (body?.project?.status === "failed") throw new Error(`synthesis failed: ${body.project.error}`);
      return body?.project?.status === "ready" ? body : null;
    },
    { label: "synthesis" },
  );
  check("graph built", ready.graph?.themes.length >= 1, String(ready.graph?.themes.length));
  check("gaps found", ready.gaps.length >= 1, String(ready.gaps.length));
  check("review has citations", /\[\d+\]/.test(ready.review?.markdown ?? ""));
  check("review coverage > 0", ready.review?.coverage > 0, String(ready.review?.coverage));
  check("monitor started", ready.monitor?.active === true);

  const removed = await del(`/api/projects/${id}`);
  check("cleanup delete", removed.res.status === 200, String(removed.res.status));

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error("\nDeployed E2E crashed:", e.message);
  process.exit(1);
});
