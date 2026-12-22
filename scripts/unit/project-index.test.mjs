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
