/* Klarity durable-workflow E2E — needs KLARITY_RUNTIME=inngest and `npm run dev:inngest`. Usage: BASE_URL=http://localhost:4317 npm run test:e2e:inngest */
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

async function waitFor(fn, timeout = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("timeout");
}

async function main() {
  console.log("\nKlarity E2E — durable Inngest workflow\n");

  const created = await req("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Inngest durable run",
      question: "Does chronic microplastic exposure drive neuroinflammation in mammals?",
    }),
  });
  check("project created", created.res.status === 201, String(created.res.status));
  check("runtime is inngest", created.body.project?.runtime === "inngest", created.body.project?.runtime);
  const id = created.body.project?.id;

  const analyzed = await waitFor(async () => {
    const { body } = await req(`/api/projects/${id}`);
    if (body?.project?.status === "failed") throw new Error(body.project.error);
    return body?.project?.status === "awaiting-approval" ? body : null;
  });
  check("pipeline reached awaiting-approval", true);
  check("12 papers discovered", analyzed.papers.length === 12, String(analyzed.papers.length));
  check("12 papers analysed", Object.keys(analyzed.insights).length === 12, String(Object.keys(analyzed.insights).length));
  check("progress ledger complete", analyzed.progress.analyzed === 12, JSON.stringify(analyzed.progress));
  check(
    "batch ledger primitive recorded",
    analyzed.log.some((l) => l.primitive === "batchEvents"),
  );
  await waitFor(async () => {
    const { body } = await req(`/api/projects/${id}`);
    return body?.log?.some((l) => l.primitive === "step.waitForEvent") ? body : null;
  }, 15000);
  check("waitForEvent primitive recorded", true);

  const approve = await req(`/api/projects/${id}/approve`, { method: "POST" });
  check("approve accepted", approve.res.status === 200, String(approve.res.status));

  const ready = await waitFor(async () => {
    const { body } = await req(`/api/projects/${id}`);
    if (body?.project?.status === "failed") throw new Error(body.project.error);
    return body?.project?.status === "ready" ? body : null;
  });
  check("synthesis reached ready", true);
  check("graph built", ready.graph?.themes.length >= 3, String(ready.graph?.themes.length));
  check("gaps found", ready.gaps.length >= 1, String(ready.gaps.length));
  check("review written with citations", /\[\d+\]/.test(ready.review?.markdown ?? ""));
  check("monitor started", ready.monitor?.active === true);
  check(
    "invoke primitive recorded",
    ready.log.some((l) => l.primitive === "step.invoke"),
  );
  check(
    "experiment primitive recorded",
    ready.log.some((l) => l.primitive === "group.experiment"),
  );
  check(
    "monitor sleep primitive recorded",
    ready.log.some((l) => l.primitive === "step.sleep"),
  );
  check(
    "review records the experiment run",
    typeof ready.review?.experimentRunId === "string" && ready.review.experimentRunId.length > 0,
    String(ready.review?.experimentRunId),
  );

  const rating = await req(`/api/projects/${id}/review/rating`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rating: "helpful" }),
  });
  check("rating accepted", rating.res.status === 200, String(rating.res.status));
  const scored = await waitFor(async () => {
    const { body } = await req(`/api/projects/${id}`);
    const entry = body?.log?.find(
      (l) =>
        l.step === "review-rating" &&
        (l.message.includes("scored against run") || l.message.includes("Score write unavailable")),
    );
    return entry ? body : null;
  }, 30000);
  check("rating event handled by the Inngest function", true);
  check(
    "rating score attempted against the run",
    scored.log.some(
      (l) => l.step === "review-rating" && l.message.includes("scored against run"),
    ) ||
      scored.log.some(
        (l) => l.step === "review-rating" && l.message.includes("Score write unavailable"),
      ),
  );

  const removed = await req(`/api/projects/${id}`, { method: "DELETE" });
  check("cleanup delete", removed.res.status === 200, String(removed.res.status));

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error("\nInngest E2E crashed:", e);
  process.exit(1);
});
