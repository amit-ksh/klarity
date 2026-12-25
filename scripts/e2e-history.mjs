/*
 * Draft history and comment threads E2E. Starts its own servers, so it needs
 * `npm run build` first and nothing else running:
 *
 *   npm run test:e2e:history
 */
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { diffDrafts, diffWords, quoteIsGone } from "../src/lib/diff.ts";
import { checker, startPeople } from "./lib/people.mjs";

const { check, crash, finish } = checker();
let people;

try {
  console.log("\nKlarity E2E — draft history and comments\n");

  /* ── comparing text ── */
  const kinds = (before, after) => diffDrafts(before, after).map((b) => b.kind).join();
  check("diff: unchanged", kinds("a\n\nb", "a\n\nb") === "same,same");
  check("diff: insert and delete", kinds("a\n\nc", "a\n\nb\n\nc") === "same,added,same" && kinds("a\n\nb", "b") === "removed,same");
  check("diff: edited paragraph", kinds("one two\n\nz", "one three\n\nz") === "changed,same");
  const words = diffWords("the old result held", "the new result held firmly");
  const side = (skip) => words.filter((p) => p.kind !== skip).map((p) => p.text).join("");
  check("diff: both sides rebuild exactly", side("added") === "the old result held" && side("removed") === "the new result held firmly");
  check("quote found through formatting", !quoteIsGone("A **bold** [claim](https://x.y) here", "bold claim here"));
  check("missing quote reported, unless math makes it unsure", quoteIsGone("Other text", "bold claim") && !quoteIsGone("$x^2$ text", "bold claim"));

  people = await startPeople(["owner", "ana", "cleo"], Number(process.env.HISTORY_E2E_PORT ?? 4336), Date.now().toString(36));
  const { idOf, call, until } = people;
  const id = (
    await call("owner", "POST", "/api/projects", {
      title: "History check",
      question: "Does chronic microplastic exposure drive neuroinflammation in mammals?",
    })
  ).body.project.id;
  const P = `/api/projects/${id}`;
  await until("owner", id, (b) => b.project.status === "awaiting-approval", "library");
  for (const [who, role] of [["ana", "editor"], ["cleo", "commenter"]]) {
    const { invite } = (await call("owner", "POST", `${P}/invites`, { role })).body;
    await call(who, "POST", `/api/invites/${invite.token}`);
  }
  await call("owner", "POST", `${P}/approve`);
  await until("owner", id, (b) => b.project.status === "ready", "review");
  await call("owner", "POST", `${P}/paper`);
  let bundle = await until("owner", id, (b) => b.manuscript && b.project.status === "ready", "manuscript");

  const list = async (doc) => (await call("owner", "GET", `${P}/versions?doc=${doc}`)).body.versions;
  const text = async (v) => (await call("owner", "GET", `${P}/versions/${v.id}`)).body.markdown;
  const draft = async (doc) => (await call("owner", "GET", P)).body[doc];
  const stamp = (d) => d.editedAt ?? d.createdAt ?? d.writtenAt;
  const save = async (who, doc, markdown, baseVersion) => call(who, "PATCH", `${P}/${doc}`, { markdown, baseVersion });

  /* ── versions ── */
  const generated = bundle.review.markdown;
  let versions = await list("review");
  check("generated review starts the history", versions.length === 1 && versions[0].source === "ai");
  await save("owner", "review", `${generated}\n\nOwner one`, stamp(bundle.review));
  await save("owner", "review", `${generated}\n\nOwner two`);
  versions = await list("review");
  check("quick saves by one person merge", versions.length === 2 && versions[0].authorName === "owner" && versions[0].authorId === idOf("owner"));
  check("the merged version holds the latest text", (await text(versions[0])).endsWith("Owner two"));

  const opened = await draft("review"); // the owner opens the editor here
  const byAna = await save("ana", "review", `${generated}\n\nAna's edit`, stamp(opened));
  check("another person starts a new version", byAna.status === 200 && (await list("review"))[0].authorName === "ana");
  const stale = await save("owner", "review", `${generated}\n\nStale`, stamp(opened));
  check("stale save returns 409 with the newer draft", stale.status === 409 && stale.body.current.markdown.endsWith("Ana's edit"));
  check("stale save changes nothing", (await draft("review")).markdown.endsWith("Ana's edit") && (await list("review")).length === 3);
  check("draft shows who edited it", (await draft("review")).editedBy === "ana");
  check("commenter cannot edit", (await save("cleo", "review", "x")).status === 403);

  const [anas, , first] = await list("review");
  check("commenter can read but not restore", (await call("cleo", "GET", `${P}/versions/${first.id}`)).status === 200 && (await call("cleo", "POST", `${P}/versions/${first.id}/restore`)).status === 403);
  await call("ana", "PATCH", `${P}/versions/${anas.id}`, { label: "Sent to advisor" });
  await call("owner", "POST", `${P}/versions/${first.id}/restore`);
  versions = await list("review");
  check("restore brings back the exact text", (await draft("review")).markdown === generated);
  check("restore keeps the later version", versions.length === 4 && versions[0].source === "restore" && versions[1].label === "Sent to advisor" && (await text(versions[1])).endsWith("Ana's edit"));

  await call("owner", "PATCH", `${P}/manuscript`, { markdown: "# Mine\n\nWritten by hand, not to be lost." });
  const before = stamp(await draft("manuscript"));
  await call("owner", "POST", `${P}/paper`);
  await until("owner", id, (b) => stamp(b.manuscript) !== before && b.project.status === "ready", "regeneration");
  versions = await list("manuscript");
  check("regenerating keeps the manual draft", versions[0].source === "ai" && (await text(versions[1])).includes("not to be lost"));

  // A project from before this feature: a draft without any history.
  const historyDir = path.join(".data", Buffer.from(`HISTORY#${id}`).toString("base64url"));
  rmSync(historyDir, { recursive: true });
  const old = (await draft("review")).markdown;
  await save("ana", "review", `${old}\n\nFirst tracked edit`);
  versions = await list("review");
  check("text from before the feature is preserved", versions.length === 2 && versions[1].source === "earlier" && (await text(versions[1])) === old);

  /* ── guests ── */
  const { token } = (await call("owner", "POST", `${P}/share`, { permission: "edit" })).body.shareLink;
  const guestSave = (body) => call("owner", "PATCH", `/api/share/${token}/manuscript`, body);
  const guestText = "# Guest draft\n\nEdited through the link.";
  check("guest must give a name to edit", (await guestSave({ markdown: guestText })).status === 400);
  const guest = await guestSave({ markdown: guestText, authorName: "Dr. Reviewer" });
  versions = await list("manuscript");
  check("guest edit is recorded as a guest", guest.status === 200 && versions[0].source === "share" && versions[0].authorName === "Dr. Reviewer" && versions[0].authorId === null);

  /* ── comments ── */
  const post = (who, body) => call(who, "POST", `${P}/comments`, body);
  const patch = (who, cid, body) => call(who, "PATCH", `${P}/comments/${cid}`, body);
  const root = (await post("cleo", { target: "review", body: "Is this right?", quote: "a quoted passage" })).body.comment;
  check("quote is kept on workspace comments", root.quote === "a quoted passage");
  const reply = await post("ana", { body: "Yes, see table 2.", parentId: root.id });
  check("reply joins the thread and its target", reply.status === 201 && reply.body.comment.parentId === root.id && reply.body.comment.target === "review");
  check("no replies to replies", (await post("ana", { body: "x", parentId: reply.body.comment.id })).status === 404);
  check("author edits their comment", (await patch("cleo", root.id, { body: "Is this correct?" })).body.comment.editedAt !== null);
  check("even the owner cannot rewrite others", (await patch("owner", root.id, { body: "changed" })).status === 403);
  check("author's delete can't remove others' replies", (await call("cleo", "DELETE", `${P}/comments/${root.id}`)).status === 409);
  const other = (await post("ana", { body: "Another point" })).body.comment;
  check("commenter cannot resolve others' threads", (await patch("cleo", other.id, { resolved: true })).status === 403);
  check("editor resolves a thread", (await patch("ana", root.id, { resolved: true })).body.comment.resolvedBy === "ana");
  check("thread can be reopened", (await patch("cleo", root.id, { resolved: false })).body.comment.resolvedAt === null);
  await patch("ana", root.id, { resolved: true });
  const guestReply = await call("owner", "POST", `/api/share/${token}/comments`, { authorName: "Dr. Reviewer", body: "Agreed", parentId: other.id });
  check("guest can reply", guestReply.status === 201 && guestReply.body.comment.parentId === other.id);

  const shared = JSON.stringify((await call("owner", "GET", `/api/share/${token}`)).body);
  check(
    "share page has no account ids, editor names or history",
    !["owner", "ana", "cleo"].some((w) => shared.includes(idOf(w))) && !/editedBy|authorId|"versions"|"resolvedBy":"/.test(shared),
  );
  check("deleting a comment removes its replies", (await call("owner", "DELETE", `${P}/comments/${root.id}`)).status === 200 && !(await call("owner", "GET", P)).body.comments.some((c) => c.parentId === root.id));

  await call("owner", "DELETE", P);
  check("deleting the project deletes its history", !existsSync(historyDir) || (await import("node:fs")).readdirSync(historyDir).length === 0);
} catch (e) {
  crash(e);
} finally {
  people?.stop();
}
finish();
