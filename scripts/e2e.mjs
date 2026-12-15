/* Klarity end-to-end test — run against a server started with KLARITY_RUNTIME=inline KLARITY_FIXTURES=1.
   Usage: BASE_URL=http://localhost:4317 npm run test:e2e */
const BASE = process.env.BASE_URL ?? "http://localhost:4317";

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function request(path, init) {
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

const get = (path) => request(path);
const post = (path, data) =>
  request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
const del = (path) => request(path, { method: "DELETE" });

async function waitFor(fn, { timeout = 30000, interval = 250, label = "condition" } = {}) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    last = await fn();
    if (last) return last;
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error(`timed out waiting for ${label} after ${timeout}ms`);
}

async function main() {
  console.log("\nKlarity E2E — inline runtime, fixture literature, heuristic AI\n");

  /* ── health ─────────────────────────────────────────────────────── */
  const health = await get("/api/health");
  check("health responds 200", health.res.status === 200, String(health.res.status));
  check("runtime is inline", health.body.runtime === "inline", JSON.stringify(health.body));
  check("fixtures enabled", health.body.fixtures === true);
  check("LLM path disabled for deterministic run", health.body.llm === false);

  /* ── validation ─────────────────────────────────────────────────── */
  const bad = await post("/api/projects", { title: "x", question: "short" });
  check("invalid project rejected with 400", bad.res.status === 400, String(bad.res.status));
  check("validation returns field issues", Array.isArray(bad.body.issues) && bad.body.issues.length >= 2);

  /* ── create + pipeline ──────────────────────────────────────────── */
  const created = await post("/api/projects", {
    title: "Microplastics & neuroinflammation",
    question:
      "Does chronic microplastic exposure drive neuroinflammation in mammalian models?",
  });
  check("project created 201", created.res.status === 201, JSON.stringify(created.body).slice(0, 200));
  const id = created.body.project?.id;
  check("project has id", typeof id === "string" && id.startsWith("p_"), id);

  const analyzed = await waitFor(
    async () => {
      const { body } = await get(`/api/projects/${id}`);
      if (!body?.project) return null;
      if (body.project.status === "failed") throw new Error(`pipeline failed: ${body.project.error}`);
      return body.project.status === "awaiting-approval" ? body : null;
    },
    { label: "library analysis", timeout: 40000 },
  );

  check("status is awaiting-approval", analyzed.project.status === "awaiting-approval");
  check("12 fixture papers discovered", analyzed.papers.length === 12, String(analyzed.papers.length));
  check(
    "all 12 papers analysed",
    Object.keys(analyzed.insights).length === 12,
    String(Object.keys(analyzed.insights).length),
  );
  check(
    "progress ledger is complete",
    analyzed.progress.analyzed === 12 && analyzed.progress.total === 12,
    JSON.stringify(analyzed.progress),
  );
  check(
    "top 3 cited papers pinned",
    analyzed.papers.filter((p) => p.pinned).length === 3,
    String(analyzed.papers.filter((p) => p.pinned).length),
  );
  const firstInsight = analyzed.insights[analyzed.papers[0].id];
  check(
    "insight has objective/findings/claims",
    Boolean(firstInsight?.objective) && firstInsight.findings.length > 0 && firstInsight.claims.length > 0,
  );
  check("insight engine is heuristic", firstInsight?.engine === "heuristic", firstInsight?.engine);

  const steps = new Set(analyzed.log.map((l) => l.step));
  for (const step of ["validate-project", "discover-literature", "fan-out-analysis", "await-library-approval"]) {
    check(`trace contains ${step}`, steps.has(step));
  }
  check(
    "trace records primitives",
    analyzed.log.some((l) => l.primitive === "step.run") &&
      analyzed.log.some((l) => l.primitive === "step.sendEvent") &&
      analyzed.log.some((l) => l.primitive === "step.waitForEvent"),
  );

  /* ── pages render ───────────────────────────────────────────────── */
  for (const [path, needle] of [
    ["/", "Klarity"],
    ["/projects", "Research projects"],
    ["/design", "Design system"],
    [`/projects/${id}`, "Klarity"],
  ]) {
    const page = await get(path);
    check(`page ${path} renders`, page.res.status === 200 && page.text.includes(needle), String(page.res.status));
  }

  /* ── approve → synthesis ────────────────────────────────────────── */
  const approve = await post(`/api/projects/${id}/approve`);
  check("approve accepted", approve.res.status === 200, JSON.stringify(approve.body).slice(0, 200));

  const ready = await waitFor(
    async () => {
      const { body } = await get(`/api/projects/${id}`);
      if (!body?.project) return null;
      if (body.project.status === "failed") throw new Error(`synthesis failed: ${body.project.error}`);
      return body.project.status === "ready" ? body : null;
    },
    { label: "synthesis", timeout: 40000 },
  );

  check("status is ready", ready.project.status === "ready");
  check("evidence graph has themes", ready.graph?.themes.length >= 3, String(ready.graph?.themes.length));
  check(
    "themes carry stance links",
    ready.graph?.themes.every((t) => t.links.length > 0 && ["supports", "contradicts", "mixed"].includes(t.links[0].stance)),
  );
  check("gaps found", ready.gaps.length >= 1, String(ready.gaps.length));
  check(
    "gap has kind/rationale/question",
    ready.gaps.every((g) => g.kind && g.rationale && g.question),
  );
  check("review written", Boolean(ready.review?.markdown));
  check("review includes references", ready.review?.markdown.includes("## References"));
  check("review has numeric citations", /\[\d+\]/.test(ready.review?.markdown ?? ""));
  check(
    "review references map citations to papers",
    Array.isArray(ready.review?.references) && ready.review.references.length > 0,
  );
  check("review coverage > 0", ready.review?.coverage > 0, String(ready.review?.coverage));
  check("review engine is heuristic", ready.review?.engine === "heuristic", ready.review?.engine);
  check("review variant is thematic or debate", ["thematic", "debate"].includes(ready.review?.variant));
  check("monitor started", ready.monitor?.active === true, JSON.stringify(ready.monitor));
  check(
    "synthesis trace recorded",
    ["evidence-graph", "gap-finder", "write-review", "research-monitor"].every((s) =>
      ready.log.some((l) => l.step === s),
    ),
  );

  /* ── rating ─────────────────────────────────────────────────────── */
  const rating = await post(`/api/projects/${id}/review/rating`, { rating: "helpful" });
  check("rating accepted", rating.res.status === 200, String(rating.res.status));
  check("rating stored", rating.body.review?.rating === "helpful", rating.body.review?.rating);

  /* ── research memory ────────────────────────────────────────────── */
  const note1 = await post(`/api/projects/${id}/notes`, {
    text: "Hypothesis: microglial activation precedes blood–brain barrier disruption.",
    kind: "hypothesis",
    paperId: ready.papers[0].id,
  });
  const note2 = await post(`/api/projects/${id}/notes`, {
    text: "Decision: prioritise dose–response studies over single-dose experiments.",
    kind: "decision",
    paperId: null,
  });
  check("first note created", note1.res.status === 201, String(note1.res.status));
  check("second note created", note2.res.status === 201, String(note2.res.status));

  const remembered = await waitFor(
    async () => {
      const { body } = await get(`/api/projects/${id}`);
      return body?.memory?.noteCount >= 2 ? body : null;
    },
    { label: "memory digest", timeout: 15000 },
  );
  check("memory digest covers both notes", remembered.memory.noteCount >= 2, String(remembered.memory.noteCount));
  check("memory has summary", Boolean(remembered.memory.summary));
  check("memory engine is heuristic", remembered.memory.engine === "heuristic", remembered.memory.engine);
  check("notes listed", remembered.notes.length >= 2, String(remembered.notes.length));

  /* ── monitor check ──────────────────────────────────────────────── */
  const beforeChecks = remembered.monitor?.checks ?? 0;
  const checked = await post(`/api/projects/${id}/monitor/check`);
  check("monitor check accepted", checked.res.status === 200, String(checked.res.status));
  check(
    "monitor check incremented",
    checked.body.monitor?.checks === beforeChecks + 1,
    `${beforeChecks} → ${checked.body.monitor?.checks}`,
  );
  check("monitor has lastCheckedAt", Boolean(checked.body.monitor?.lastCheckedAt));

  /* ── list + delete ──────────────────────────────────────────────── */
  const list = await get("/api/projects");
  check("project appears in list", list.body.projects?.some((p) => p.id === id));
  const listed = list.body.projects.find((p) => p.id === id);
  check("list includes paperCount", listed?.paperCount === 12, String(listed?.paperCount));

  const removed = await del(`/api/projects/${id}`);
  check("delete accepted", removed.res.status === 200, String(removed.res.status));
  const gone = await get(`/api/projects/${id}`);
  check("deleted project returns 404", gone.res.status === 404, String(gone.res.status));

  /* ── summary ────────────────────────────────────────────────────── */
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) {
    console.error("\nFailures:");
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("\nE2E crashed:", e);
  process.exit(1);
});
