import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { app, store } from "./setup.mjs";

const { searchLiterature } = await app("lib/sources/index");

// Each test starts with arXiv free, so that only the test about waiting has to wait.
beforeEach(() => store.del("SOURCE#arxiv", "LAST"));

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

test("arXiv is asked by one search at a time, three seconds apart", async (t) => {
  t.mock.method(console, "warn", () => {});
  const asked = [];
  let open = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    if (new URL(url).host.includes("openalex")) return Response.json({ results: [] });
    asked.push(Date.now());
    assert.equal(++open, 1, "one connection");
    await new Promise((r) => setTimeout(r, 50));
    open--;
    return new Response("<feed></feed>");
  });
  // One word each, so that no search is repeated with fewer words.
  await Promise.all([searchLiterature("microplastics"), searchLiterature("hippocampus")]);
  assert.equal(asked.length, 2);
  assert.ok(asked[1] - asked[0] >= 2_950, `${asked[1] - asked[0]} ms apart`);
});

test("a search that can't get a turn at arXiv asks to try again", async (t) => {
  t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.ok(new URL(url).host.includes("openalex"), "arXiv is left alone");
    return Response.json({ results: [] });
  });
  await store.put("USAGE#source-arxiv", "LOCK#ask", { until: Date.now() + 3_600_000 });
  // A fast clock: every look at it is a second later.
  let now = Date.now();
  t.mock.method(Date, "now", () => (now += 1_000));
  t.after(() => store.del("USAGE#source-arxiv", "LOCK#ask"));
  await assert.rejects(searchLiterature("microplastics"), { retryAfterSec: 5 });
});
