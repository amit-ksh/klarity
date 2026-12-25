import assert from "node:assert/strict";
import { test } from "node:test";
import { app } from "./setup.mjs";

const { searchLiterature } = await app("lib/sources/index");

test("Semantic Scholar is only asked when it is switched on", async (t) => {
  delete process.env.KLARITY_FIXTURES;
  delete process.env.SEMANTIC_SCHOLAR_ENABLED;
  const asked = [];
  t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "fetch", async (url) => {
    asked.push(new URL(url).host);
    return new Response("{}", { status: 400 });
  });

  assert.deepEqual(await searchLiterature("chain of thought"), { papers: [], source: "none" });
  assert.ok(asked.some((h) => h.includes("openalex")) && asked.some((h) => h.includes("arxiv")), "the other sources are asked");
  assert.ok(!asked.some((h) => h.includes("semanticscholar")), "no request reaches Semantic Scholar");

  process.env.SEMANTIC_SCHOLAR_ENABLED = "1";
  t.after(() => delete process.env.SEMANTIC_SCHOLAR_ENABLED);
  await searchLiterature("chain of thought");
  assert.ok(asked.some((h) => h.includes("semanticscholar")));
});
