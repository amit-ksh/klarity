/*
 * Live LLM E2E — uses the configured LLM_API_KEY (Fireworks or any OpenAI-compatible endpoint).
 * Start the app with fixtures for deterministic literature:
 *
 *   KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 npm run start
 *   npm run test:e2e:llm
 *
 * This makes real inference calls and costs a small amount.
 */
const BASE = process.env.BASE_URL ?? "http://localhost:4317";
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

async function waitFor(fn, timeout = 180000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("timeout");
}

async function main() {
  console.log("\nKlarity E2E — live LLM path\n");

  const health = await req("/api/health", { headers: { "x-health-key": process.env.HEALTH_KEY ?? "" } });
  check("LLM is configured", health.body.llm === true, JSON.stringify(health.body));
  if (health.body.llm !== true) {
    console.error("\nSet LLM_API_KEY in .env.local first.");
    process.exit(1);
  }

  const created = await req("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Live LLM check",
      question: "Does chronic microplastic exposure drive neuroinflammation in mammals?",
    }),
  });
  check("project created", created.res.status === 201, String(created.res.status));
  const id = created.body.project?.id;

  const analyzed = await waitFor(async () => {
    const { body } = await req(`/api/projects/${id}`);
    if (body?.project?.status === "failed") throw new Error(body.project.error);
    return body?.project?.status === "awaiting-approval" ? body : null;
  });
  const insights = Object.values(analyzed.insights);
  const llmCount = insights.filter((i) => i.engine === "llm").length;
  check("12 papers analysed", insights.length === 12, String(insights.length));
  check("most insights came from the LLM", llmCount >= 10, `${llmCount}/12`);
  console.log(`        insight engines: ${llmCount} llm, ${12 - llmCount} heuristic`);

  const approve = await req(`/api/projects/${id}/approve`, { method: "POST" });
  check("approve accepted", approve.res.status === 200, String(approve.res.status));

  const ready = await waitFor(async () => {
    const { body } = await req(`/api/projects/${id}`);
    if (body?.project?.status === "failed") throw new Error(body.project.error);
    return body?.project?.status === "ready" ? body : null;
  });
  check("graph built by the LLM", ready.graph?.engine === "llm", ready.graph?.engine);
  check("review written by the LLM", ready.review?.engine === "llm", ready.review?.engine);
  check("review has citations", /\[\d+\]/.test(ready.review?.markdown ?? ""));
  check("review coverage > 0", ready.review?.coverage > 0, String(ready.review?.coverage));
  console.log(`        review: ${ready.review?.variant}, coverage ${(ready.review?.coverage * 100).toFixed(0)}%`);
  console.log(`        sample insight: ${insights[0]?.objective?.slice(0, 110)}`);

  const removed = await req(`/api/projects/${id}`, { method: "DELETE" });
  check("cleanup delete", removed.res.status === 200, String(removed.res.status));

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error("\nLive LLM E2E crashed:", e);
  process.exit(1);
});
