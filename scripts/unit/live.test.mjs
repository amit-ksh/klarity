import assert from "node:assert/strict";
import { test } from "node:test";
import * as Y from "yjs";
import { app, store } from "./setup.mjs";

const repo = await app("lib/repo");
const live = await app("lib/live");
const { editDraft, listVersions, getVersion } = await app("lib/history");
const { fromBase64, rewriteText, spliceText, textOf, toBase64 } = await app("lib/live-text");
const ACE = { source: "restore", author: { id: "x", name: "X" } };

async function draft(id, markdown) {
  await repo.createProject({ id, ownerId: "ana", title: id, question: "?", status: "ready", error: null, createdAt: id, updatedAt: id, runtime: "inline" });
  await store.put(`P#${id}`, "MANUSCRIPT", { markdown, engine: "llm", createdAt: "2026-01-01T00:00:00.000Z" });
}
const stored = async (id) => (await store.get(`P#${id}`, "MANUSCRIPT")).markdown;

/** A browser: its own copy, and a queue of what it hasn't sent. */
class Client {
  constructor(project, name) {
    Object.assign(this, { project, name, doc: new Y.Doc(), queue: [], known: null, id: `client-${name}` });
    this.doc.on("update", (u, origin) => origin !== "remote" && this.queue.push(u));
  }
  get text() {
    return textOf(this.doc).toString();
  }
  type(next) {
    spliceText(textOf(this.doc), next);
  }
  replace(a, b) {
    assert.ok(this.text.includes(a), `${this.name} has no “${a}”`);
    this.type(this.text.replace(a, b));
  }
  async sync(leaving = false) {
    const queue = this.queue.splice(0);
    const r = await live.sync(this.project, "manuscript", { id: this.name, name: this.name }, {
      clientId: this.id,
      update: queue.length ? toBase64(Y.mergeUpdates(queue)) : null,
      vector: toBase64(Y.encodeStateVector(this.doc)),
      known: this.known,
      cursor: null,
      leaving,
    });
    if (r.update) Y.applyUpdate(this.doc, fromBase64(r.update), "remote");
    this.known = r.seq;
    return r;
  }
}
async function settle(...clients) {
  for (let i = 0; i < 3; i++) for (const c of clients) await c.sync();
  for (const c of clients) assert.equal(c.text, clients[0].text, "everyone has the same text");
  return clients[0].text;
}

test("rewrites and splices rebuild the text exactly", () => {
  for (const apply of [spliceText, rewriteText]) {
    for (const [a, b] of [["", "x"], ["a\nb\nc", "a\nB\nc\n"], ["one\n\ntwo", "two"], ["hi 😀!", "hi 😃!"], ["aaa", "aa"]]) {
      const doc = new Y.Doc();
      textOf(doc).insert(0, a);
      apply(textOf(doc), b);
      assert.equal(textOf(doc).toString(), b);
    }
  }
});

test("two people typing at once both keep their text", async () => {
  await draft("t1", "# Title\n\nFirst paragraph.\n\nSecond paragraph.");
  const ana = new Client("t1", "ana");
  const ben = new Client("t1", "ben");
  await Promise.all([ana.sync(), ben.sync()]);
  assert.equal(ana.text, ben.text, "opening together seeds the text once");
  ana.replace("First", "Very first");
  ben.replace("Second paragraph.", "Second paragraph, longer.");
  const text = await settle(ana, ben);
  assert.equal(text, "# Title\n\nVery first paragraph.\n\nSecond paragraph, longer.");
  ana.replace("Very first paragraph.", "Very first paragraph by Ana.");
  ben.replace("Very first", "BEN Very first");
  assert.ok((await settle(ana, ben)).includes("BEN Very first paragraph by Ana."), "even in the same sentence");
  const { peers } = await ana.sync();
  assert.deepEqual(peers.map((p) => p.name), ["ben"]);
});

test("offline edits merge later, and a repeated request counts once", async () => {
  await draft("t2", "Alpha.\n\nBeta.");
  const ana = new Client("t2", "ana");
  const ben = new Client("t2", "ben");
  await settle(ana, ben);
  ana.replace("Alpha.", "Alpha, offline.");
  const lost = [...ana.queue];
  for (let i = 0; i < 60; i++) {
    ben.type(`${ben.text}!`);
    await ben.sync();
  }
  await ana.sync();
  ana.queue.push(...lost); // the answer never arrived, so the browser sends it again
  const text = await settle(ana, ben);
  assert.equal(text, `Alpha, offline.\n\nBeta.${"!".repeat(60)}`);
});

test("saves to the draft and history under both names", async () => {
  await draft("t3", "Start.");
  const ana = new Client("t3", "ana");
  const ben = new Client("t3", "ben");
  await settle(ana, ben);
  ana.type("Start. Ana.");
  await ana.sync(true);
  assert.equal(await stored("t3"), "Start. Ana.", "leaving saves");
  await ben.sync();
  ben.type(`${ben.text} Ben.`);
  assert.equal((await ben.sync(true)).saved, true);
  const versions = await listVersions("t3", "manuscript");
  assert.deepEqual(versions.map((v) => [v.source, v.authorName]), [["live", "ana, ben"], ["earlier", "Before version history"]]);
  assert.equal((await getVersion("t3", versions[0].id)).markdown, "Start. Ana. Ben.");
});

test("leaving at the same moment saves everyone's last words", async () => {
  for (let round = 0; round < 10; round++) {
    const id = `leave${round}`;
    await draft(id, "Start.");
    const people = ["ana", "ben", "cy"].map((n) => new Client(id, n));
    await settle(...people);
    for (const p of people) p.type(`${p.text} ${p.name}`);
    const replies = await Promise.all(people.map((p) => p.sync(true)));
    const text = await stored(id);
    assert.ok(people.every((p) => text.includes(p.name)), `round ${round}: ${text}`);
    assert.ok(replies.every((r) => r.saved));
  }
});

test("a change from elsewhere is merged, not overwritten and not doubled", async () => {
  await draft("t4", "One.\n\nTwo.\n\nThree.");
  const ana = new Client("t4", "ana");
  const ben = new Client("t4", "ben");
  await settle(ana, ben);
  ana.replace("One.", "One by Ana."); // typed, not yet sent
  ben.replace("Two.", "Two by Ben.");
  await ben.sync(); // sent, not yet saved
  await editDraft("t4", "manuscript", "One.\n\nTwo.\n\nThree by a guest.", { source: "share", author: { id: null, name: "Guest" } });
  await Promise.all([ana.sync(), ben.sync()]); // both servers notice at once
  const text = await settle(ana, ben);
  assert.equal(text, "One by Ana.\n\nTwo by Ben.\n\nThree by a guest.");
  await ana.sync(true);
  assert.equal(await stored("t4"), text);

  const [first] = (await listVersions("t4", "manuscript")).slice(-1);
  const old = (await getVersion("t4", first.id)).markdown;
  await editDraft("t4", "manuscript", old, ACE);
  assert.equal(await settle(ana, ben), old, "a restore reaches people who are editing");
});

test("many people, random edits, everyone converges and nothing is stuck", async () => {
  await draft("t5", Array.from({ length: 20 }, (_, i) => `Paragraph ${i}.`).join("\n\n"));
  const people = ["a", "b", "c", "d"].map((n) => new Client("t5", n));
  let seed = 7;
  const random = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 300; i++) {
    const p = people[random(4)];
    if (random(3)) {
      const at = random(p.text.length + 1);
      p.type(random(4) ? `${p.text.slice(0, at)}${p.name}${p.text.slice(at)}` : p.text.slice(0, at) + p.text.slice(at + 3));
    } else await Promise.all(people.filter(() => random(2)).map((x) => x.sync()));
  }
  const text = await settle(...people);
  await people[0].sync(true);
  assert.equal(await stored("t5"), text);
  assert.ok(store.rows("LIVE#t5#manuscript", "U#").length < 60, "old updates are merged together");
  assert.equal(store.rows("LIVE#t5#manuscript", "STATE#").length, 1);
  assert.equal(new Client("t5", "late").known, null);
  const late = new Client("t5", "late");
  await late.sync();
  assert.equal(late.text, text, "a newcomer gets it all");
  await repo.deleteProject("t5");
  assert.equal(store.rows("LIVE#t5#manuscript").length, 0);
});

test("bad input can't damage the draft", async () => {
  await draft("t6", "Safe.");
  const ana = new Client("t6", "ana");
  await ana.sync();
  const send = (over) => live.sync("t6", "manuscript", { id: "ana", name: "ana" }, { clientId: "client-ana", update: null, vector: toBase64(Y.encodeStateVector(ana.doc)), known: null, cursor: null, leaving: false, ...over });
  await assert.rejects(send({ update: toBase64(new Uint8Array([1, 2, 3, 250])) }), { status: 400 });
  const huge = new Client("t6", "huge");
  await huge.sync();
  huge.type("x".repeat(210_000));
  await assert.rejects(huge.sync(), { status: 413 });
  ana.type("");
  await ana.sync(true);
  assert.equal(await stored("t6"), "Safe.", "clearing the page isn't saved over the draft");
  await assert.rejects(live.sync("nope", "manuscript", { id: "a", name: "a" }, { clientId: "client-a", update: null, vector: "AA==", known: null, cursor: null, leaving: false }), { status: 404 });
});
