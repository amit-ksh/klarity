/*
 * Analysis cache E2E. Starts a fake LLM and its own production server, so it needs
 * `npm run build` first and nothing else running:
 *
 *   npm run test:e2e:cache
 *
 * The fake LLM counts per-paper calls, which is what the cache is meant to save.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { PDFDocument, StandardFonts } from "pdf-lib";

const PORT = Number(process.env.CACHE_E2E_PORT ?? 4327);
const LLM_PORT = PORT + 1;
const BASE = `http://localhost:${PORT}`;
const RUN = Date.now().toString(36); // unique model names keep earlier runs' entries out

let passed = 0;
let failed = 0;
const check = (name, ok, detail = "") => {
  if (ok) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
};

/* ── fake LLM ── */
let paperPrompts = [];
let broken = false;
const llm = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const user = JSON.parse(raw).messages.at(-1).content;
    if (user.startsWith("Paper:")) paperPrompts.push(user);
    if (broken) {
      res.writeHead(400).end("broken on purpose");
      return;
    }
    const insight = {
      objective: `Objective ${paperPrompts.length}`,
      methodology: "Method",
      findings: ["Finding"],
      claims: [{ text: "Claim", strength: "strong", sourceExcerpt: null, sourcePage: null }],
      studyType: "RCT",
      sampleSize: null,
    };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(insight) } }] }));
  });
});

/* ── app server ── */
let server;
async function start(env) {
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
    stdio: "ignore",
    env: {
      ...process.env,
      KLARITY_TABLE: "", // never touch a real table
      KLARITY_RUNTIME: "inline",
      KLARITY_FIXTURES: "1",
      KLARITY_AUTH_DISABLED: "1",
      KLARITY_CACHE: "1",
      MAX_PROJECTS_PER_DAY: "0",
      MAX_ACTIVE_PROJECTS: "0",
      LLM_API_KEY: "fake",
      LLM_BASE_URL: `http://localhost:${LLM_PORT}`,
      ...env,
    },
  });
  for (let i = 0; i < 120; i++) {
    const health = await fetch(`${BASE}/api/health`).then((r) => r.json()).catch(() => null);
    if (health) {
      if (health.storage !== "local-files") throw new Error("refusing to run against a real table");
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("server did not start (run `npm run build` first)");
}
async function stop() {
  if (!server || server.exitCode !== null) return;
  const exited = new Promise((r) => server.once("exit", r));
  server.kill();
  await exited;
}

const api = async (path, init) => {
  const res = await fetch(BASE + path, init);
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
async function waitFor(fn, label) {
  for (let i = 0; i < 240; i++) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`timed out waiting for ${label}`);
}

/** Create a project, wait for its library, and count the paper calls that took. */
async function project(question) {
  paperPrompts = [];
  const { body } = await api("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Cache check", question }),
  });
  const id = body.project.id;
  const bundle = await waitFor(async () => {
    const b = (await api(`/api/projects/${id}`)).body;
    return b.project?.status === "awaiting-approval" ? b : null;
  }, "library");
  return { id, bundle, insights: Object.values(bundle.insights), calls: paperPrompts.length };
}
const remove = (p) => api(`/api/projects/${p.id}`, { method: "DELETE" });

/** Trigger a re-analysis and wait until its log line shows up. */
async function rerun(id, trigger) {
  const count = async () =>
    (await api(`/api/projects/${id}`)).body.log.filter((l) => l.step === "reanalyze-paper").length;
  const before = await count();
  paperPrompts = [];
  const res = await trigger();
  if (res.status >= 300) throw new Error(`re-analysis request returned ${res.status}`);
  await waitFor(async () => (await count()) > before, "re-analysis");
  return paperPrompts.length;
}

async function pdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  page.drawText("Private uploaded text about microglia and nanoplastics.", {
    x: 40,
    y: 700,
    size: 11,
    font: await doc.embedFont(StandardFonts.Helvetica),
  });
  return new Blob([await doc.save()], { type: "application/pdf" });
}
const upload = (id, paperId, file) => () => {
  const form = new FormData();
  form.set("paperId", paperId);
  form.set("file", file, "paper.pdf");
  return api(`/api/projects/${id}/pdf`, { method: "POST", body: form });
};

const Q1 = "Does chronic microplastic exposure drive neuroinflammation in mammals?";
const Q2 = "Which study designs are used to measure nanoplastic uptake in tissue?";

try {
  await new Promise((r) => llm.listen(LLM_PORT, r));
  const file = await pdf();
  const model = `fake-${RUN}`;

  console.log("\nKlarity E2E — analysis cache\n");
  await start({ LLM_MODEL: model, KLARITY_DEMO_USER_ID: `cache-a-${RUN}` });

  const first = await project(Q1);
  check("first project analyses all 12 papers", first.calls === 12, String(first.calls));
  check("first results are not marked cached", first.insights.every((i) => i.engine === "llm" && !i.cached));
  check("prompts leave out the research question", paperPrompts.every((p) => !p.includes(Q1)));

  const second = await project(Q2);
  check("different question, same papers: no LLM calls", second.calls === 0, String(second.calls));
  check("reused results are marked cached", second.insights.length === 12 && second.insights.every((i) => i.cached));
  check(
    "claim ids belong to their paper",
    second.insights.every((i) => i.claims.every((c) => c.id.startsWith(`${i.paperId}:`))),
  );
  check("log shows cached analyses", second.bundle.log.some((l) => l.message.includes("llm, cached")));

  const paperId = second.bundle.papers[0].id;
  const again = await rerun(second.id, () =>
    api(`/api/projects/${second.id}/papers/${paperId}/reanalyze`, { method: "POST" }),
  );
  check("re-analyse makes a fresh call", again === 1, String(again));
  const missing = await api(`/api/projects/${second.id}/papers/nope/reanalyze`, { method: "POST" });
  check("re-analyse of an unknown paper is 404", missing.status === 404, String(missing.status));

  check("new PDF is analysed", (await rerun(first.id, upload(first.id, paperId, file))) === 1);
  check("same PDF, same account: reused", (await rerun(second.id, upload(second.id, paperId, file))) === 0);
  await remove(first);
  await remove(second);
  await stop();

  await start({ LLM_MODEL: model, KLARITY_DEMO_USER_ID: `cache-b-${RUN}` });
  const other = await project(Q1);
  check("another account reuses abstract analyses", other.calls === 0, String(other.calls));
  check("another account never reuses a PDF analysis", (await rerun(other.id, upload(other.id, paperId, file))) === 1);
  await remove(other);
  await stop();

  await start({ LLM_MODEL: `${model}-next`, KLARITY_DEMO_USER_ID: `cache-c-${RUN}` });
  broken = true;
  const outage = await project(Q1);
  check("LLM failure falls back to heuristics", outage.insights.every((i) => i.engine === "heuristic"));
  broken = false;
  const recovered = await project(Q1);
  check(
    "a new model misses, and heuristic results were not cached",
    recovered.calls === 12 && recovered.insights.every((i) => i.engine === "llm" && !i.cached),
    String(recovered.calls),
  );
  await remove(outage);
  await remove(recovered);
  await stop();

  await start({ LLM_MODEL: model, KLARITY_CACHE: "0", KLARITY_DEMO_USER_ID: `cache-d-${RUN}` });
  const off = await project(Q1);
  check("KLARITY_CACHE=0 turns reuse off", off.calls === 12, String(off.calls));
  await remove(off);
} catch (e) {
  failed++;
  console.error("\nCache E2E crashed:", e);
} finally {
  await stop();
  llm.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
