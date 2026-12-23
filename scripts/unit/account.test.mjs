import assert from "node:assert/strict";
import { test } from "node:test";
import { app, store } from "./setup.mjs";

Object.assign(process.env, { KLARITY_AUTH_DISABLED: "1", KLARITY_FIXTURES: "1", KLARITY_RUNTIME: "inline", KLARITY_BILLING_TEST: "1" });
const account = await app("lib/account");
const repo = await app("lib/repo");
const limits = await app("lib/limits");
const history = await app("lib/history");
const usage = await app("lib/usage");

const user = (id, name, email) => ({ id, name, email, emailVerified: true });
const ana = user("u-ana", "Ana Lopez", "Ana@Example.org");
const ben = user("u-ben", "Ben Ortiz", "ben@example.org");
const at = () => new Date().toISOString();
const project = (id, owner) => ({ id, ownerId: owner.id, title: id, question: "q", status: "ready", error: null, createdAt: at(), updatedAt: at(), runtime: "inline" });
const comment = (id, who, extra = {}) => ({ id, projectId: "p-ben", target: "general", targetId: null, authorName: who.name, authorId: who.id, body: "x", quote: null, createdAt: `${at()}${id}`, parentId: null, mentions: [], editedAt: null, resolvedAt: null, resolvedBy: null, ...extra });
const everything = () => JSON.stringify([...store.items.entries()].filter(([k]) => !k.startsWith("AUDIT#")));
const read = async (who) => JSON.parse((await Array.fromAsync(account.exportAccount(who))).join(""));

test("download, then delete, leaves nothing of the person", async () => {
  await repo.createProject(project("p-ana", ana));
  await repo.createProject(project("p-ben", ben));
  for (const [who, role] of [[ben, "owner"], [ana, "editor"]]) {
    await repo.saveMember("p-ben", { userId: who.id, name: who.name, email: who.email, role, addedAt: at() });
  }
  await repo.saveComment("p-ben", comment("c1", ana));
  await repo.saveComment("p-ben", comment("c2", ben, { body: "@Ana Lopez please check", mentions: [ana.id], resolvedBy: "Ana Lopez" }));
  await repo.log("p-ben", "team", "Ana Lopez joined as editor");
  const vote = (who) => ({ paperId: "w1", userId: who.id, userName: who.name, decision: "include", reason: "", notes: "", updatedAt: at() });
  await repo.voteScreening(await repo.getProject("p-ben"), vote(ana));
  await repo.voteScreening(await repo.getProject("p-ben"), vote(ben));
  await store.put("P#p-ben", "MANUSCRIPT", { markdown: "Draft text here", createdAt: at(), references: [] });
  await history.editDraft("p-ben", "manuscript", "Draft text edited by Ana", { source: "edit", author: ana });
  await store.put(`USER#${ana.id}`, "NOTIFY", { token: "unsub-token" });
  await store.put("UNSUBSCRIBE#unsub-token", "META", { userId: ana.id });
  await store.put("FEEDBACK", "f1", { message: "Nice", userId: ana.id, email: ana.email });

  const data = await read(ana);
  assert.deepEqual([data.projects.map((p) => p.project.id), data.contributions[0].comments.length, data.contributions[0].screening.length], [["p-ana"], 1, 1]);
  assert.ok(!JSON.stringify(data).includes("unsub-token"), "no secrets in the download");

  await account.deleteAccount(ana);
  const left = everything();
  for (const trace of [ana.id, "Ana Lopez", ana.email, "unsub-token"]) assert.ok(!left.includes(trace), `still stored: ${trace}`);
  const comments = await repo.listComments("p-ben");
  assert.deepEqual([comments[0].authorName, comments[0].authorId, comments[1].body, comments[1].authorName], ["Former member", null, "@Former member please check", "Ben Ortiz"]);
  assert.equal((await repo.listScreening("p-ben"))[0].decision, "include", "their decision still counts");
  assert.equal(store.rows("P#p-ben", "VOTE#").length, 2);
  assert.equal(await repo.getProject("p-ana"), null);
  assert.equal((await repo.getProject("p-ben")).ownerId, ben.id);
});

test("someone else with the same name keeps it", async () => {
  const twin = user("u-twin", "Kim Lee", "k1@example.org");
  const other = user("u-other", "Kim Lee", "k2@example.org");
  await repo.createProject(project("p-kim", other));
  await repo.saveMember("p-kim", { userId: other.id, name: "Kim Lee", email: null, role: "owner", addedAt: at() });
  await repo.saveMember("p-kim", { userId: twin.id, name: "Kim Lee", email: null, role: "editor", addedAt: at() });
  await repo.saveComment("p-kim", comment("k1", twin));
  await repo.saveComment("p-kim", comment("k2", other));
  await repo.removeMember("p-kim", twin.id); // left before deleting the account
  await account.deleteAccount(twin);
  assert.deepEqual((await repo.listComments("p-kim")).map((c) => c.authorName), ["Former member", "Kim Lee"]);
});

test("signing up again doesn't reset the month's projects", async () => {
  const first = user("u-1", "Eve", "eve@example.org");
  await limits.createWithinLimits(project("e1", first));
  await account.deleteAccount(first);
  const again = user("u-2", "Eve", "EVE@example.org ");
  await account.carryOverUse(again);
  assert.equal(await usage.used("u-2", "project-starts", "month"), 1);
  await account.carryOverUse(again);
  assert.equal(await usage.used("u-2", "project-starts", "month"), 1, "counted once");
});

test("a running subscription has to be cancelled first", async () => {
  const pro = user("u-pro", "Pro", "pro@example.org");
  const sub = { id: "s", accountId: pro.id, status: "active", productId: null, priceId: null, currentPeriodEnd: null, cancelAtPeriodEnd: false, updatedAt: at() };
  await repo.saveSubscription(sub);
  await repo.createProject(project("p-pro", pro));
  await assert.rejects(account.deleteAccount(pro), /Cancel your subscription/);
  assert.ok(await repo.getProject("p-pro"), "nothing was deleted");
  await repo.saveSubscription({ ...sub, cancelAtPeriodEnd: true });
  await account.deleteAccount(pro);
  assert.equal(await repo.getProject("p-pro"), null);
  assert.equal((await repo.listSubscriptions(pro.id)).length, 1, "billing record is kept");
});
