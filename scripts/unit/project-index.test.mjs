import assert from "node:assert/strict";
import { test } from "node:test";
import { app, store } from "./setup.mjs";

const repo = await app("lib/repo");
const project = (id, ownerId, day) => ({
  id,
  ownerId,
  title: id,
  question: "q",
  status: "ready",
  error: null,
  createdAt: `2026-01-${day}T00:00:00.000Z`,
  updatedAt: "",
  runtime: "inline",
});
/** A project as saved before owners had index rows. */
async function legacy(p) {
  await store.put(`P#${p.id}`, "META", p);
  await store.put("PROJECTS", `${p.createdAt}#${p.id}`, { id: p.id });
}
const ids = (list) => list.map((p) => p.id).join();

test("project index", async () => {
  await legacy(project("old1", "ana", "01"));
  await legacy(project("old2", "ana", "03"));
  for (let i = 0; i < 40; i++) await legacy(project(`other${i}`, "ben", "02"));
  await repo.createProject(project("new", "ana", "05"));

  assert.equal(ids(await repo.listProjects("ana")), "new,old2,old1", "older projects are found, newest first");

  store.reads = [];
  await store.put("P#new", "PAPER#1", { id: "1" });
  await store.put("P#new", "PAPER#2", { id: "2" });
  const [first] = await repo.listProjects("ana");
  assert.equal(first.paperCount, 2);
  assert.ok(!store.reads.some((r) => r.includes("other") || r.startsWith("query PROJECTS")), "reads nobody else's projects");
  assert.ok(!store.reads.some((r) => r.includes("query P#")), "does not load papers to count them");

  await repo.createProject(project("newer", "ana", "06"));
  assert.equal(ids(await repo.listProjects("ana")), "newer,new,old2,old1", "new projects are indexed");
  await repo.deleteProject("new");
  await repo.deleteProject("old1");
  assert.equal(ids(await repo.listProjects("ana")), "newer,old2");
  assert.ok(!store.rows("USER#ana", "OWNED#").some((sk) => sk.includes("old1")), "deleting removes the row");

  // The admin console deletes projects without knowing about these rows.
  await store.del("P#old2", "META");
  assert.equal(ids(await repo.listProjects("ana")), "newer", "a leftover row is ignored");
  assert.equal((await repo.listProjects("ben")).length, 40);
  assert.equal((await repo.listProjects("nobody")).length, 0);
});

test("cost doesn't grow with everyone else's projects", async () => {
  store.items.clear();
  for (let i = 0; i < 3000; i++) await legacy(project(`x${i}`, `user${i % 1000}`, "02"));
  assert.equal((await repo.listProjects("user7")).length, 3, "the first visit indexes everyone");
  assert.equal(store.rows("USER#user8", "OWNED#").length, 3);

  // A project saved by the previous version while this one rolls out is still found.
  await legacy(project("late", "slow", "03"));
  store.reads = [];
  assert.equal(ids(await repo.listProjects("slow")), "late");
  assert.ok(store.reads.length < 20, `${store.reads.length} reads`);

  await store.put("PROJECTS_META", "OWNERS_INDEXED", { at: Date.now() - 2 * 3_600_000 });
  store.reads = [];
  await repo.listProjects("someone new");
  assert.ok(!store.reads.some((r) => r.startsWith("query PROJECTS ")), "later first visits don't read the full index");

  store.reads = [];
  await repo.deleteProject("x7");
  assert.ok(!store.reads.some((r) => r.startsWith("query PROJECTS ")), "neither does deleting");
  assert.ok(!store.rows("PROJECTS").some((sk) => sk.endsWith("#x7")));
  assert.equal((await repo.listProjects("user7")).length, 2);
});
