import assert from "node:assert/strict";
import { after, test } from "node:test";
import { fakeReferences } from "../lib/fake-references.mjs";
import { app, store } from "./setup.mjs";

const fake = await fakeReferences();
after(() => fake.close());
Object.assign(process.env, {
  ZOTERO_API_URL: fake.url,
  MENDELEY_API_URL: fake.url,
  MENDELEY_CLIENT_ID: "id",
  MENDELEY_CLIENT_SECRET: "secret",
  KLARITY_SECRET: "x".repeat(40),
  KLARITY_RUNTIME: "inline",
  LLM_API_KEY: "",
  AI_DAILY_ALLOWANCE_FREE: "0", // tested elsewhere
});
const repo = await app("lib/repo");
const { checkZoteroKey } = await app("lib/reference-managers");
const sync = await app("lib/reference-sync");
const { encrypt, decrypt } = await app("lib/secrets");

const make = async (id) => {
  const project = { id, ownerId: "ana", title: id, question: "?", status: "ready", error: null, createdAt: id, updatedAt: id, runtime: "inline" };
  await repo.createProject(project);
  return project;
};
const paper = (id, title, url = null) => ({ id, source: "openalex", title, abstract: "Text.", year: 2024, authors: ["Jane Q. Doe", "WHO"], venue: "Brain", url, citations: 0, topics: [], pinned: false, addedAt: "", fromMonitor: false, hasFullText: false, fullTextPages: 0 });
const link = (provider, collectionId) => ({ provider, collectionId, collectionName: "", userId: "ana", userName: "Ana", lastSyncAt: null });
const zItem = (key, title, extra = {}) => ({ key, data: { itemType: "journalArticle", title, creators: [{ creatorType: "author", firstName: "A", lastName: "B" }, { creatorType: "editor", name: "No" }], date: "March 2021", ...extra } });
const { key, userId } = await checkZoteroKey("goodkey0goodkey0");
await sync.saveConnection("ana", "zotero", "ana", { key, userId });

test("credentials are encrypted, bound to their owner, and never shown", async () => {
  assert.ok(!JSON.stringify([...store.items.values()]).includes("goodkey"));
  assert.deepEqual(Object.keys(await sync.getConnection("ana", "zotero")).sort(), ["account", "connectedAt"]);
  const sealed = encrypt({ a: 1 }, "ana:zotero");
  assert.deepEqual(decrypt(sealed, "ana:zotero"), { a: 1 });
  assert.throws(() => decrypt(sealed, "ben:zotero"));
  await assert.rejects(checkZoteroKey("wrongkey0wrongkey"), /doesn't recognise/);
  await assert.rejects(checkZoteroKey("readonly0readonly"), /write access/);
});

test("Zotero: both directions, and a second sync changes nothing", async () => {
  const project = await make("z1");
  await repo.savePaper("z1", paper("p1", "Only here", "https://doi.org/10.1000/AAA"));
  await repo.savePaper("z1", paper("p2", "Same DOI, other title", "https://doi.org/10.1000/bbb"));
  await repo.savePaper("z1", paper("p3", "same   TITLE"));
  fake.state.zotero = [
    zItem("Z1", "Different wording", { DOI: "10.1000/BBB" }),
    zItem("Z2", "Same title"),
    zItem("Z3", "Only in Zotero", { publicationTitle: "Nature", DOI: "10.1000/ccc" }),
    { key: "N", data: { itemType: "note" } },
    zItem("Z4", "Only in Zotero"),
  ];
  assert.deepEqual(await sync.syncReferences(project, link("zotero", "COLL")), { imported: 1, exported: 1, failed: 0, remaining: 0, overLimit: 0 });
  const got = (await repo.listPapers("z1")).find((p) => p.title === "Only in Zotero");
  assert.deepEqual([got.year, got.venue, got.authors, got.url], [2021, "Nature", ["A B"], "https://doi.org/10.1000/ccc"]);
  const sent = fake.state.zotero.find((i) => i.key.startsWith("NEW")).data;
  assert.deepEqual(sent.creators[0], { creatorType: "author", firstName: "Jane Q.", lastName: "Doe" });
  assert.ok(sent.DOI === "10.1000/aaa" && sent.collections[0] === "COLL");
  assert.deepEqual(await sync.syncReferences(project, link("zotero", "COLL")), { imported: 0, exported: 0, failed: 0, remaining: 0, overLimit: 0 });

  fake.state.zotero = fake.state.zotero.filter((i) => !i.key.startsWith("NEW"));
  fake.state.zotero[0].data.title = "Renamed there";
  assert.deepEqual(await sync.syncReferences(project, link("zotero", "COLL")), { imported: 0, exported: 0, failed: 0, remaining: 0, overLimit: 0 }, "removed items are not sent back, renamed ones not duplicated");
  assert.ok(!fake.state.requests.some((r) => /^(DELETE|PUT|PATCH)/.test(r)), "never deletes or changes anything");
  await repo.deleteProject("z1");
  assert.ok(![...store.items.keys()].some((k) => k.startsWith("REFPAIRS#z1")));
});

test("large collections come in parts; refused papers are reported", async () => {
  const project = await make("z2");
  fake.state.zotero = Array.from({ length: 30 }, (_, i) => zItem(`B${i}`, `Bulk paper number ${i}`));
  const free = await sync.syncReferences(project, link("zotero", "COLL"));
  assert.deepEqual([free.imported, free.remaining, free.overLimit], [25, 0, 5], "Free libraries stop at 25");
  await repo.deleteProject("z2");
  await repo.createProject(project);
  // Pro from here on
  await store.put("BILLING#ana", "SUBSCRIPTION#s", { id: "s", status: "active", productId: null, priceId: null, currentPeriodEnd: null });
  await repo.savePaper("z2", paper("bad", "refuse me"));
  fake.state.zotero = Array.from({ length: 60 }, (_, i) => zItem(`B${i}`, `Bulk paper number ${i}`));
  assert.deepEqual(await sync.syncReferences(project, link("zotero", "COLL")), { imported: 50, exported: 0, failed: 1, remaining: 10, overLimit: 0 });
  assert.equal((await sync.syncReferences(project, link("zotero", "COLL"))).imported, 10);
});

test("Mendeley: refreshes the sign-in, survives a filing failure, no duplicates", async () => {
  const project = await make("m1");
  await repo.savePaper("m1", paper("p1", "Here one"));
  await repo.savePaper("m1", paper("p2", "Here two"));
  await sync.saveConnection("ana", "mendeley", "Mendeley", { access: "old", refresh: "r", expiresAt: 0 });
  fake.state.mendeley = [{ id: "in", title: "In folder", year: 2020, authors: [{ last_name: "Solo" }], websites: ["javascript:alert(1)"] }, { id: "out", title: "Elsewhere in library" }];
  fake.state.folder = new Set(["in"]);
  fake.state.failFolder = 1;
  const result = await sync.syncReferences(project, link("mendeley", "F"));
  assert.deepEqual(result, { imported: 1, exported: 2, failed: 0, remaining: 0, overLimit: 0 });
  assert.equal(fake.state.refreshed, 1);
  const papers = await repo.listPapers("m1");
  assert.ok(!papers.some((p) => p.title === "Elsewhere in library"), "only the chosen folder");
  assert.equal(papers.find((p) => p.title === "In folder").url, null, "unsafe links are dropped");
  assert.equal(fake.state.folder.size, 3);
  assert.deepEqual(await sync.syncReferences(project, link("mendeley", "F")), { imported: 0, exported: 0, failed: 0, remaining: 0, overLimit: 0 });
  assert.equal(fake.state.mendeley.length, 4);
});

test("one sync at a time, and failures release the lock", async () => {
  const project = await make("l1");
  await store.put("P#l1", "REFLOCK", { at: new Date().toISOString() });
  await assert.rejects(sync.syncReferences(project, link("zotero", "COLL")), /already running/);
  await store.del("P#l1", "REFLOCK");
  await assert.rejects(sync.syncReferences(project, link("zotero", "GONE")), /no longer exists/);
  assert.equal(await store.get("P#l1", "REFLOCK"), null);
  await sync.deleteConnection("ana", "zotero");
  await assert.rejects(sync.syncReferences(project, link("zotero", "COLL")), /Connect Zotero/);
});
