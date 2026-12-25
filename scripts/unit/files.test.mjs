import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { app, store } from "./setup.mjs";

const repo = await app("lib/repo");
const files = await app("lib/files");
const project = (id) => ({ id, ownerId: "ana", title: id, question: "q", status: "ready", error: null, createdAt: "2026-01-01", updatedAt: "", runtime: "inline" });
const paper = (id) => ({ id, title: id, pinned: false, citations: 0, hasFullText: false, fullTextPages: 0 });
const big = new Uint8Array(500_000).map((_, i) => i % 251);
const itemsWith = (text) => [...store.items.keys()].filter((k) => k.includes(text));

test("without a bucket, files stay in the table", async () => {
  await repo.createProject(project("p1"));
  await repo.savePaper("p1", paper("W#1"));
  await repo.saveFullText("p1", "W#1", ["page one", "page two"]);
  assert.deepEqual(await repo.getFullText("p1", "W#1"), ["page one", "page two"]);
  assert.equal((await repo.getPaper("p1", "W#1")).fullTextPages, 2);
  await repo.saveFullText("p1", "W#1", ["only page"]);
  assert.deepEqual(await repo.getFullText("p1", "W#1"), ["only page"], "a new upload replaces every page");

  await repo.saveFigure("p1", { id: "f1", kind: "image", createdAt: "" });
  await files.saveImage("p1", "f1", "image/png", big);
  const image = await files.readImage("p1", "f1");
  assert.ok(image.mime === "image/png" && Buffer.from(big).equals(image.buffer));

  assert.equal(store.rows("P#p1").filter((sk) => sk.includes("TEXT")).length, 0, "text is not in the project partition");
  await repo.deleteProject("p1");
  assert.deepEqual(itemsWith("p1"), [], "deleting a project leaves nothing behind");
});

test("text from older versions is moved when the project opens", async () => {
  await repo.createProject(project("p2"));
  await repo.savePaper("p2", paper("W2"));
  await store.put("P#p2", "FULLTEXT#W2#0001", "old one");
  await store.put("P#p2", "FULLTEXT#W2#0002", "old two");
  assert.deepEqual(await repo.getFullText("p2", "W2"), ["old one", "old two"], "readable before the move");
  await repo.getBundle("p2");
  assert.equal(store.rows("P#p2", "FULLTEXT#").length, 0);
  assert.deepEqual(await repo.getFullText("p2", "W2"), ["old one", "old two"], "and after it");
});

test("a half-written upload reads as missing, not as partial text", async () => {
  await store.put("TEXT#p3#W3", "PAGE#0001", "part");
  assert.equal(await files.readText("p3", "W3"), null);
});

test("with a bucket, files go to S3", async (t) => {
  const objects = new Map();
  const s3 = createServer((req, res) => {
    const url = new URL(req.url, "http://s3");
    const key = decodeURIComponent(url.pathname).replace(/^\/bucket\/?/, "");
    const parts = [];
    req.on("data", (c) => parts.push(c));
    req.on("end", () => {
      const body = Buffer.concat(parts);
      if (req.method === "PUT") {
        objects.set(key, { body, type: req.headers["content-type"] });
        res.end();
      } else if (req.method === "GET" && key) {
        const found = objects.get(key);
        if (!found) return res.writeHead(404).end("<Error><Code>NoSuchKey</Code></Error>");
        res.writeHead(200, { "Content-Type": found.type }).end(found.body);
      } else if (req.method === "GET") {
        const keys = [...objects.keys()].filter((k) => k.startsWith(url.searchParams.get("prefix"))).slice(0, 2);
        res.end(`<ListBucketResult>${keys.map((k) => `<Contents><Key>${k}</Key></Contents>`).join("")}</ListBucketResult>`);
      } else if (req.method === "DELETE") {
        objects.delete(key);
        res.writeHead(204).end();
      } else {
        for (const [, k] of body.toString().matchAll(/<Key>([^<]+)<\/Key>/g)) objects.delete(k);
        res.end("<DeleteResult/>");
      }
    });
  });
  await new Promise((r) => s3.listen(0, r));
  t.after(() => s3.close());

  // An image uploaded before the bucket existed.
  await repo.createProject(project("p4"));
  await repo.saveFigure("p4", { id: "before", kind: "image", createdAt: "" });
  await files.saveImage("p4", "before", "image/png", big);

  Object.assign(process.env, {
    KLARITY_BUCKET: "bucket",
    AWS_ENDPOINT_URL_S3: `http://localhost:${s3.address().port}`,
    AWS_REGION: "us-east-1",
    AWS_ACCESS_KEY_ID: "test",
    AWS_SECRET_ACCESS_KEY: "test",
    // Plain bodies, so the fake server doesn't have to decode signed chunks.
    AWS_REQUEST_CHECKSUM_CALCULATION: "WHEN_REQUIRED",
  });

  await repo.savePaper("p4", paper("a/b#c"));
  await repo.saveFullText("p4", "a/b#c", ["é one", "two"]);
  await repo.saveFigure("p4", { id: "after", kind: "image", createdAt: "" });
  await files.saveImage("p4", "after", "image/webp", big);
  assert.equal(objects.size, 2);
  assert.equal(itemsWith("TEXT#p4").length + itemsWith("FIG#p4#after").length, 0, "nothing new in the table");
  assert.deepEqual(await repo.getFullText("p4", "a/b#c"), ["é one", "two"]);
  assert.ok(Buffer.from(big).equals((await files.readImage("p4", "after")).buffer));
  assert.equal((await files.readImage("p4", "before")).mime, "image/png", "older images still open");
  assert.equal(await files.readImage("p4", "none"), null);

  objects.set("projects/p44/figures/x", { body: Buffer.from("x"), type: "image/png" });
  await files.saveImage("p4", "after2", "image/webp", big);
  await repo.deleteFigure("p4", "after");
  assert.ok(await files.readImage("p4", "after2"), "a similar id is untouched");
  assert.equal(await files.readImage("p4", "after"), null);
  await repo.deleteProject("p4");
  assert.deepEqual([...objects.keys()], ["projects/p44/figures/x"], "only this project's files are deleted");
  assert.deepEqual(itemsWith("p4\u0000"), []);
  assert.deepEqual(itemsWith("#p4#"), []);
});
