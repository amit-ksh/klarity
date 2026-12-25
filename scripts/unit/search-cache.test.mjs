import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { app, store } from "./setup.mjs";

delete process.env.KLARITY_FIXTURES;
const { searchCached } = await app("lib/sources/cached");

const HOUR = 3_600_000;
const work = {
  id: "https://openalex.org/W1", title: "One", publication_year: 2024, cited_by_count: 3, doi: null,
  abstract_inverted_index: { ["microplastics ".repeat(12)]: [0] },
};
const arxiv = "<feed><entry><id>http://arxiv.org/abs/2401.00001v1</id><title>Two</title><published>2024-01-01T00:00:00Z</published></entry></feed>";
let asked = [];
let openalex;

beforeEach((t) => {
  store.items.clear();
  asked = [];
  openalex = () => Response.json({ results: [work] });
  t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "fetch", async (url) => {
    const { host } = new URL(url);
    asked.push(host);
    return host.includes("openalex") ? openalex() : new Response(arxiv);
  });
});

test("the same search is asked once a day, however it is typed", async (t) => {
  const first = await searchCached("Microplastics  and memory ", 20);
  assert.deepEqual([first.source, first.papers.length, first.reused], ["OpenAlex", 1, false]);
  const again = await searchCached("microplastics and memory", 20);
  assert.deepEqual([again.source, again.papers[0].id, again.reused], ["OpenAlex", "W1", true]);
  assert.equal(asked.length, 1);

  await searchCached("microplastics and memory", 12);
  await searchCached("microplastics and sleep", 20);
  assert.equal(asked.length, 3, "another limit or question is another search");

  const now = Date.now();
  t.mock.method(Date, "now", () => now + 25 * HOUR);
  assert.equal((await searchCached("microplastics and memory", 20)).reused, false, "a day later");
});

test("results from the backup source are kept for an hour", async (t) => {
  openalex = () => new Response("bad", { status: 400 });
  assert.equal((await searchCached("microplastics", 20)).source, "arXiv");
  assert.equal((await searchCached("microplastics", 20)).reused, true);

  openalex = () => Response.json({ results: [work] });
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 2 * HOUR);
  const later = await searchCached("microplastics", 20);
  assert.deepEqual([later.source, later.reused], ["OpenAlex", false]);
});

test("finding nothing is not remembered", async () => {
  openalex = () => Response.json({ results: [] });
  globalThis.fetch.mock.mockImplementation(async (url) =>
    new URL(url).host.includes("openalex") ? openalex() : new Response("<feed></feed>"),
  );
  assert.equal((await searchCached("zzzz", 20)).papers.length, 0);
  openalex = () => Response.json({ results: [work] });
  assert.equal((await searchCached("zzzz", 20)).papers.length, 1);
});
