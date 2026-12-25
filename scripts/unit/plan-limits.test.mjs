import assert from "node:assert/strict";
import { test } from "node:test";
import { app, store } from "./setup.mjs";

process.env.KLARITY_FIXTURES = "1";
process.env.PADDLE_PRO_PRODUCT_ID = "pro_klarity";
process.env.PADDLE_PRO_MONTHLY_PRICE_ID = "pri_month";
const { getEntitlement } = await app("lib/billing");
const pipe = await app("lib/pipeline");
const { paperRoom } = await app("lib/limits");

const DAY = 86_400_000;
const subscribe = (who, extra = {}) =>
  store.put(`BILLING#${who}`, "SUBSCRIPTION#s1", {
    id: "s1", accountId: who, status: "active", productId: "pro_klarity", priceId: "pri_month",
    currentPeriodEnd: new Date(Date.now() + DAY).toISOString(), ...extra,
  });
const planOf = async (who) => (await getEntitlement(who)).plan;
const project = async (id, ownerId) => {
  const p = { id, ownerId, title: id, question: "Does chronic microplastic exposure harm memory?", status: "ready", createdAt: "2026-01-01T00:00:00.000Z" };
  await store.put(`P#${id}`, "META", p);
  return p;
};

test("only a current Klarity Pro subscription counts as Pro", async () => {
  await subscribe("a");
  assert.equal(await planOf("a"), "pro");
  await subscribe("b", { productId: "pro_other", priceId: "pri_cheap" });
  assert.equal(await planOf("b"), "free", "another product in the same Paddle account");
  await subscribe("c", { productId: null });
  assert.equal(await planOf("c"), "pro", "known price, product not sent");
  await subscribe("d", { productId: null, priceId: null });
  assert.equal(await planOf("d"), "pro", "stored before ids were");
  await subscribe("e", { currentPeriodEnd: new Date(Date.now() - DAY).toISOString() });
  assert.equal(await planOf("e"), "free", "period over");
});

test("the monitor runs for Pro and pauses when the plan ends", async () => {
  await project("m", "mia");
  assert.equal(await pipe.startMonitorState("m"), null, "a Free project gets no monitor");
  assert.equal(await store.get("P#m", "MONITOR"), null);

  await subscribe("mia");
  assert.equal((await pipe.startMonitorState("m")).active, true);
  await pipe.monitorCheck("m");
  assert.equal((await store.get("P#m", "MONITOR")).checks, 1);

  await subscribe("mia", { status: "canceled" });
  const papers = store.rows("P#m", "PAPER#").length;
  assert.deepEqual(await pipe.monitorCheck("m"), { newPapers: [], stopped: true }, "the schedule ends");
  const state = await store.get("P#m", "MONITOR");
  assert.deepEqual([state.active, state.checks, store.rows("P#m", "PAPER#").length], [false, 1, papers]);

  await subscribe("mia");
  await pipe.monitorCheck("m");
  assert.equal((await store.get("P#m", "MONITOR")).active, true, "resumes after paying again");
});

test("room in the library follows the owner's plan", async () => {
  const free = await project("r", "ray");
  for (let i = 0; i < 30; i++) await store.put("P#r", `PAPER#${i}`, { id: `${i}` });
  assert.equal(await paperRoom(free), 0, "already above the limit: nothing is removed, nothing added");
  await subscribe("ray");
  assert.equal(await paperRoom(free), Infinity);
});

test("an upgrade starts the checks its projects are missing", async () => {
  const repo = await app("lib/repo");
  for (const [id, status] of [["n1", "ready"], ["n2", "ready"], ["n3", "analyzing"]])
    await repo.createProject({ id, ownerId: "nia", title: id, question: "Does it?", status, createdAt: `2026-01-0${id[1]}T00:00:00.000Z` });
  assert.deepEqual(await pipe.projectsToMonitor("nia"), [], "nothing on Free");

  await subscribe("nia");
  assert.deepEqual((await pipe.projectsToMonitor("nia")).sort(), ["n1", "n2"], "finished projects only");
  await pipe.startMonitorState("n1");
  assert.deepEqual(await pipe.projectsToMonitor("nia"), ["n2"], "not the one that is checked already");
});

test("a deleted project's schedule ends", async () => {
  assert.deepEqual(await pipe.monitorCheck("gone"), { newPapers: [], stopped: true });
});
