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

test("a source that hangs is given up on, and the next one is asked", async (t) => {
  t.mock.method(console, "warn", () => {});
  const limits = [];
  // A timeout that is over at once, so that the test doesn't wait for it.
  t.mock.method(AbortSignal, "timeout", (ms) => {
    limits.push(ms);
    return AbortSignal.abort(new DOMException("timed out", "TimeoutError"));
  });
  t.mock.method(globalThis, "fetch", async (url, { signal }) => {
    if (new URL(url).host.includes("openalex")) signal.throwIfAborted();
    return new Response(
      "<feed><entry><id>http://arxiv.org/abs/2401.00001v1</id><title>One</title><published>2024-01-01T00:00:00Z</published></entry></feed>",
    );
  });
  const found = await searchLiterature("microplastics neuroinflammation");
  assert.deepEqual([found.source, found.papers.length], ["arXiv", 1]);
  assert.ok(limits.length >= 2 && limits.every((ms) => ms === 10_000), "every source has the limit");
});

test("no answer from OpenAlex is a failure, not an empty result", async (t) => {
  t.mock.method(console, "warn", () => {});
  let openalex = () => new Response("down", { status: 500 });
  t.mock.method(globalThis, "fetch", async (url) =>
    new URL(url).host.includes("openalex") ? openalex() : new Response("<feed></feed>"),
  );
  await assert.rejects(searchLiterature("microplastics"), /OpenAlex 500/);
  openalex = () => new Response('{"retryAfter":7}', { status: 429 });
  await assert.rejects(searchLiterature("microplastics"), { retryAfterSec: 7 });
  openalex = () => Response.json({ results: [] });
  assert.deepEqual(await searchLiterature("microplastics"), { papers: [], source: "none" });
});
