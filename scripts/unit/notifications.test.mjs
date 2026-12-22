import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { app, store } from "./setup.mjs";

const mails = [];
let down = false;
const ses = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (down) return res.writeHead(400, { "Content-Type": "application/json" }).end('{"message":"rejected"}');
    mails.push(JSON.parse(body));
    res.writeHead(200, { "Content-Type": "application/json" }).end('{"MessageId":"1"}');
  });
});
await new Promise((r) => ses.listen(0, r));
after(() => ses.close());
Object.assign(process.env, {
  EMAIL_FROM: "Klarity <k@example.com>",
  AWS_ENDPOINT_URL_SESV2: `http://localhost:${ses.address().port}`,
  AWS_REGION: "us-east-1",
  AWS_ACCESS_KEY_ID: "test",
  AWS_SECRET_ACCESS_KEY: "test",
});

const repo = await app("lib/repo");
const n = await app("lib/notifications");
const project = { id: "p", ownerId: "olivia", title: "Plastics\r\nBcc: x@y.z", question: "?", status: "ready", error: null, createdAt: "2026", updatedAt: "2026", runtime: "inline" };
await repo.createProject(project);
for (const id of ["ana", "ben"]) await repo.saveMember("p", { userId: id, name: id, email: null, role: "editor", addedAt: id });
const people = ["olivia", "ana", "ben"];
for (const id of people) await n.rememberContact({ id, email: `${id}@example.com`, emailVerified: id !== "ben" });
const inbox = async (id) => (await n.listNotifications(id)).map((x) => x.kind);
const to = () => mails.splice(0).map((m) => m.Destination.ToAddresses[0].split("@")[0]).sort().join();
const comment = (over) => n.notifyComment(project, { authorId: "ana", authorName: "Ana", body: "hi <b>", parentId: null, mentions: [], ...over }, over.thread ?? []);

test("one comment tells each person once, by the most specific reason", async () => {
  await comment({ mentions: ["ben", "ana"], parentId: "c1", thread: [{ authorId: "olivia" }, { authorId: "ben" }, { authorId: null }, { authorId: "ana" }] });
  assert.deepEqual([await inbox("ben"), await inbox("olivia"), await inbox("ana")], [["mention"], ["reply"], []]);
  assert.equal(to(), "olivia", "no email to an unconfirmed address");
});

test("email is escaped, on one line, and can be unsubscribed", async () => {
  await n.notify(["ana"], { project, kind: "assigned", actorId: "olivia", text: "Olivia assigned you a paper", detail: "<script>x</script>", tab: "library" });
  const [mail] = mails.splice(0);
  const { Subject, Body, Headers } = mail.Content.Simple;
  assert.ok(!/[\r\n]/.test(Subject.Data));
  assert.ok(Body.Html.Data.includes("&lt;script&gt;") && !Body.Html.Data.includes("<script>"));
  assert.ok(Body.Text.Data.includes("/projects/p?tab=library"));
  const token = Headers[0].Value.match(/t=([\w-]+)/)[1];
  assert.equal(await n.unsubscribe("wrong"), false);
  assert.equal(await n.unsubscribe(token), true);
  await n.notify(["ana"], { project, kind: "assigned", actorId: "olivia", text: "again", tab: "library" });
  assert.equal(to(), "", "no email after unsubscribing");
  assert.equal((await inbox("ana")).length, 2, "the inbox still works");
});

test("a burst of comments sends one email", async () => {
  store.items.delete(store.key("USER#olivia", "MAILED#p"));
  for (let i = 0; i < 4; i++) await comment({});
  assert.equal(to(), "olivia");
  assert.equal((await inbox("olivia")).filter((k) => k === "comment").length, 4);
});

test("only current members are told, and a mail failure breaks nothing", async () => {
  await repo.removeMember("p", "ben");
  const before = (await inbox("ben")).length;
  await n.notify(["ben", "stranger"], { project, kind: "mention", actorId: "ana", text: "x", tab: "share" });
  assert.equal((await inbox("ben")).length, before);
  assert.equal((await inbox("stranger")).length, 0);
  assert.deepEqual(await repo.validMentions(project, "hi @ana and @ben", ["ana", "ben", "olivia"]), ["ana"]);
  down = true;
  await n.notify(["olivia"], { project, kind: "papers", actorId: null, text: "new", tab: "monitor" });
  down = false;
  assert.equal((await inbox("olivia"))[0], "papers");
});

test("weekly digest: opt-in, recent only, only open projects", async () => {
  mails.length = 0;
  assert.equal(await n.sendDigest("olivia"), false, "off by default");
  await n.savePrefs("olivia", { ...(await n.getPrefs("olivia")), digest: true });
  assert.deepEqual(await n.digestRecipients(), ["olivia"]);
  assert.equal(await n.sendDigest("olivia"), true);
  assert.match(mails[0].Content.Simple.Body.Text.Data, /\d updates/);
  assert.equal(await n.sendDigest("olivia", Date.now() + 8 * 86_400_000), false, "nothing new, no email");
  await n.savePrefs("olivia", { ...(await n.getPrefs("olivia")), digest: false });
  assert.deepEqual(await n.digestRecipients(), []);
});

test("the inbox keeps the newest 100", async () => {
  for (let i = 0; i < 105; i++) await n.notify(["ana"], { project, kind: "papers", actorId: null, text: `n${i}`, tab: "monitor" });
  const all = await n.listNotifications("ana");
  assert.equal(all.length, 100);
  await n.markRead("ana", [all[0].id]);
  assert.equal((await n.listNotifications("ana")).filter((x) => x.readAt).length, 1);
  await n.markRead("ana", "all");
  assert.ok((await n.listNotifications("ana")).every((x) => x.readAt));
});
