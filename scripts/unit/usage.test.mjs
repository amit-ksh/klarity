import assert from "node:assert/strict";
import { test } from "node:test";
import { app, store } from "./setup.mjs";

const usage = await app("lib/usage");
const repo = await app("lib/repo");
const limits = await app("lib/limits");

const project = (id, ownerId, status = "ready") => ({
  id, ownerId, title: id, question: "q", status, error: null,
  createdAt: new Date().toISOString(), updatedAt: "", runtime: "inline",
});

test("an allowance can't be overspent by parallel use", async () => {
  const results = await Promise.all(Array.from({ length: 20 }, () => usage.use("ana", "ai", "day", 7)));
  assert.equal(results.filter(Boolean).length, 7);
  assert.equal(await usage.used("ana", "ai", "day"), 7);
  assert.equal(await usage.use("ana", "ai", "day", 7, 3), false, "a big request doesn't go over either");
  assert.equal(await usage.use("ben", "ai", "day", 7), true, "accounts are separate");
});

test("giving back never leaves a credit", async () => {
  await usage.giveBack("cat", "ai", "day");
  assert.equal(await usage.used("cat", "ai", "day"), 0);
});

test("periods end in UTC", () => {
  const at = new Date("2026-12-31T23:30:00Z");
  assert.equal(usage.periodKey("month", at), "2026-12");
  assert.equal(usage.periodEnd("month", at).toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(usage.periodEnd("day", at).toISOString(), "2027-01-01T00:00:00.000Z");
});

test("a lock left behind is taken over", async () => {
  await store.put("USAGE#dan", "LOCK#x", { until: Date.now() - 1 });
  assert.equal(await usage.oneAtATime("dan", "x", async () => "ran"), "ran");
  await store.put("USAGE#dan", "LOCK#x", { until: Date.now() + 5000 });
  assert.equal(await usage.oneAtATime("dan", "x", async () => "ran"), null);
});

test("a search that found nothing is refunded once", async () => {
  await limits.createWithinLimits(project("e1", "eve", "failed"));
  assert.equal(await usage.used("eve", "project-starts", "month"), 1);
  await limits.refundEmptyStart("e1");
  await limits.refundEmptyStart("e1");
  assert.equal(await usage.used("eve", "project-starts", "month"), 0);
  await repo.deleteProject("e1");
  await limits.createWithinLimits(project("e2", "eve", "failed"));
  await store.put("P#e2", "PAPER#1", { id: "1" });
  await limits.refundEmptyStart("e2");
  assert.equal(await usage.used("eve", "project-starts", "month"), 1, "work that was done still counts");
});
