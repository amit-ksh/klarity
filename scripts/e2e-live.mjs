/* Klarity live-source E2E — needs KLARITY_FIXTURES=0 and network access. Usage: BASE_URL=http://localhost:4317 npm run test:e2e:live */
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
  return { res, body, text };
}

async function waitFor(fn, timeout = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("timeout");
}

async function main() {
  console.log("\nKlarity E2E — live literature sources\n");

  const created = await req("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Live source check",
      question:
        "How does microplastic exposure affect neuroinflammation and microglial activation in the brain?",
    }),
  });
  check("project created", created.res.status === 201, String(created.res.status));
  const id = created.body.project?.id;

  const analyzed = await waitFor(async () => {
    const { body } = await req(`/api/projects/${id}`);
    if (body?.project?.status === "failed") throw new Error(body.project.error);
    return body?.project?.status === "awaiting-approval" ? body : null;
  });
  const sources = [...new Set(analyzed.papers.map((p) => p.source))];
  check("real papers discovered", analyzed.papers.length >= 3, String(analyzed.papers.length));
  check("papers came from OpenAlex or arXiv", sources.every((s) => ["openalex", "arxiv"].includes(s)), sources.join(","));
  check("all discovered papers analysed", Object.keys(analyzed.insights).length === analyzed.papers.length);
  console.log(`        source(s): ${sources.join(", ")} · ${analyzed.papers.length} papers`);
  console.log(`        sample: ${analyzed.papers[0]?.title?.slice(0, 90)}`);

  const approve = await req(`/api/projects/${id}/approve`, { method: "POST" });
  check("approve accepted", approve.res.status === 200, String(approve.res.status));
  const ready = await waitFor(async () => {
    const { body } = await req(`/api/projects/${id}`);
    if (body?.project?.status === "failed") throw new Error(body.project.error);
    return body?.project?.status === "ready" ? body : null;
  });
  check("graph built from live papers", ready.graph?.themes.length >= 1, String(ready.graph?.themes.length));
  check("gaps found", ready.gaps.length >= 1, String(ready.gaps.length));
  check("review written", Boolean(ready.review?.markdown) && ready.review.coverage > 0);

  const removed = await req(`/api/projects/${id}`, { method: "DELETE" });
  check("cleanup delete", removed.res.status === 200, String(removed.res.status));

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error("\nReal-source E2E crashed:", e);
  process.exit(1);
});
