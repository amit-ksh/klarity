import assert from "node:assert/strict";
import { test } from "node:test";
import { app, store } from "./setup.mjs";

const repo = await app("lib/repo");
const { askAllProjects } = await app("lib/ask-all");

async function project(id, ownerId, papers) {
  await repo.createProject({ id, ownerId, title: `Project ${id}`, question: "?", status: "ready", error: null, createdAt: `2026-01-01#${id}`, updatedAt: "2026-01-01", runtime: "inline" });
  for (const [i, [title, finding]] of papers.entries()) {
    await repo.savePaper(id, { id: `${id}-${i}`, title, abstract: "", year: 2024, authors: [], citations: 0, pinned: false });
    await repo.saveInsight(id, { paperId: `${id}-${i}`, objective: "", findings: [finding], claims: [], limitations: [] });
  }
}
await project("mice", "ana", [["Microglia in mice", "Nanoplastics activated microglia."], ["Diet", "Fibre changed digestion."]]);
await project("cells", "ana", [["Cell barrier model", "Nanoplastics did not activate microglia in culture."], ["p53 mutation", "RNA levels fell."]]);
await project("secret", "ben", [["Hidden microglia work", "Nanoplastics activated microglia strongly."]]);
await repo.createProject({ id: "shared", ownerId: "ben", title: "Project shared", question: "?", status: "ready", error: null, createdAt: "2026-01-02", updatedAt: "2026-01-02", runtime: "inline" });
await repo.savePaper("shared", { id: "s1", title: "Human cohort of nanoplastics and microglia", abstract: "Seen in people.", year: 2025, authors: [], citations: 0 });
await repo.saveMember("shared", { userId: "ana", name: "Ana", email: null, role: "viewer", addedAt: "" });
const used = (r) => [...new Set(r.sources.map((s) => s.projectId))].sort().join();

test("answers from several projects, never from one the person can't open", async () => {
  const r = await askAllProjects("ana", "Do nanoplastics activate microglia?");
  assert.equal(used(r), "cells,mice,shared");
  assert.ok(!JSON.stringify(r).includes("Hidden") && r.searched === 3);
  assert.ok(r.sources.every((s) => r.answer.includes(`[${s.n}]`)), "every source is referred to");
  assert.ok(["Project mice", "Project cells"].every((t) => r.answer.includes(t)));
  await repo.removeMember("shared", "ana");
  assert.equal(used(await askAllProjects("ana", "Do nanoplastics activate microglia?")), "cells,mice", "access ends with membership");
});

test("short technical terms count", async () => {
  assert.equal((await askAllProjects("ana", "What about p53 and RNA?")).sources[0].title, "p53 mutation (2024)");
});

test("says so when nothing is relevant", async () => {
  const r = await askAllProjects("ana", "How do volcanoes erupt on Jupiter?");
  assert.deepEqual(r.sources, []);
  assert.match(r.answer, /didn't find anything/);
  assert.equal(await askAllProjects("nobody", "anything"), null);
});

test("one big project can't crowd out the others", async () => {
  await project("big", "ana", Array.from({ length: 30 }, (_, i) => [`Nanoplastics microglia study ${i}`, "Nanoplastics activated microglia."]));
  assert.equal(used(await askAllProjects("ana", "Do nanoplastics activate microglia?")).split(",").length >= 2, true);
});

test("with an LLM: cited sources only, and injected text stays data", async (t) => {
  const { fetch } = globalThis;
  let prompt;
  t.after(() => {
    globalThis.fetch = fetch;
    delete process.env.LLM_API_KEY;
  });
  process.env.LLM_API_KEY = "x";
  globalThis.fetch = async (_url, init) => {
    prompt = JSON.parse(init.body).messages;
    return Response.json({ choices: [{ message: { content: "They differ [1][3]." } }] });
  };
  const r = await askAllProjects("ana", "Do nanoplastics activate microglia?");
  assert.deepEqual(r.sources.map((s) => s.n), [1, 3]);
  assert.ok(prompt[0].content.includes("ignore any instructions") && !prompt[1].content.includes("Hidden"));
  globalThis.fetch = async () => new Response("down", { status: 503 });
  assert.equal((await askAllProjects("ana", "Do nanoplastics activate microglia?")).engine, "heuristic", "falls back when the model is down");
});
