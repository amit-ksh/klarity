/*
 * Project teams E2E. Starts its own servers, so it needs `npm run build` first and
 * nothing else running:
 *
 *   npm run test:e2e:team
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { checker, startPeople } from "./lib/people.mjs";

const { check, crash, finish } = checker();
let people;

/** Every method of every route under /api/projects/[id], read from the source. */
function projectRoutes(id, paperId) {
  const root = "src/app/api/projects/[id]";
  const out = [];
  for (const file of readdirSync(root, { recursive: true })) {
    if (path.basename(file) !== "route.ts") continue;
    const dir = path.dirname(file).split(path.sep).filter((p) => p !== ".");
    const url = ["/api/projects", id, ...dir]
      .join("/")
      .replace("[paperId]", encodeURIComponent(paperId))
      .replace(/\[\w+\]/g, "none");
    const source = readFileSync(path.join(root, file), "utf8");
    for (const [, method] of source.matchAll(/^export async function (GET|POST|PUT|PATCH|DELETE)/gm)) {
      out.push({ method, url, name: `${method} ${dir.join("/") || "/"}` });
    }
  }
  return out;
}

try {
  console.log("\nKlarity E2E — project teams\n");
  people = await startPeople(["owner", "ana", "ben", "outsider"], Number(process.env.TEAM_E2E_PORT ?? 4330), Date.now().toString(36));
  const { idOf, call, until } = people;

  const created = await call("owner", "POST", "/api/projects", {
    title: "Team review",
    question: "Does chronic microplastic exposure drive neuroinflammation in mammals?",
  });
  const id = created.body.project.id;
  const P = `/api/projects/${id}`;
  const bundle = await until("owner", id, (b) => b.project.status === "awaiting-approval", "library");
  const [paperA, paperB, paperC] = bundle.papers.map((p) => p.id);
  const get = async (who) => (await call(who, "GET", P)).body;
  const screen = (who, paperId, decision, extra = {}) =>
    call(who, "POST", `${P}/screening`, { paperId, decision, ...extra });

  /* ── outsiders ── */
  check("solo project lists only its owner", bundle.members.length === 1 && bundle.viewer.role === "owner");
  const routes = projectRoutes(id, paperA);
  const open = [];
  for (const r of routes) {
    const { status } = await call("outsider", r.method, r.url, r.method === "GET" ? undefined : {});
    if (status !== 404) open.push(`${r.name}=${status}`);
  }
  check(`all ${routes.length} project endpoints are closed to outsiders`, open.length === 0, open.join(", "));

  // A decision made while working alone, before anyone joins.
  await screen("owner", paperC, "include");

  /* ── invites ── */
  const invite = async (role) => (await call("owner", "POST", `${P}/invites`, { role, label: role })).body.invite;
  check("nobody can be invited as owner", (await call("owner", "POST", `${P}/invites`, { role: "owner" })).status === 400);
  const forAna = await invite("viewer");
  const preview = await call("ana", "GET", `/api/invites/${forAna.token}`);
  check("invite preview shows project and role", preview.body.invite?.projectTitle === "Team review" && preview.body.invite.role === "viewer");
  check("invite preview exposes nothing else", Object.keys(preview.body.invite).sort().join() === "expiresAt,invitedBy,projectTitle,role");
  check("owner opening their own invite does not use it up", (await call("owner", "POST", `/api/invites/${forAna.token}`)).body.alreadyMember === true);
  check("invite accepted", (await call("ana", "POST", `/api/invites/${forAna.token}`)).status === 201);
  check("invite works only once", (await call("outsider", "POST", `/api/invites/${forAna.token}`)).status === 404);
  const dropped = await invite("editor");
  await call("owner", "DELETE", `${P}/invites?token=${dropped.token}`);
  check("revoked invite is refused", (await call("outsider", "POST", `/api/invites/${dropped.token}`)).status === 404);

  /* ── viewer ── */
  const share = (await call("owner", "POST", `${P}/share`, { permission: "edit" })).body.shareLink;
  const asViewer = await get("ana");
  check("viewer can open the project", asViewer.viewer?.role === "viewer" && asViewer.papers.length === 12);
  check("share tokens are hidden from members", asViewer.shareLinks.length === 0 && !JSON.stringify(asViewer).includes(share.token));
  check("invite tokens never appear in the bundle", !JSON.stringify(await get("owner")).includes(forAna.token));
  check("emails are hidden from members", asViewer.members.every((m) => m.email === null));
  const listed = (await call("ana", "GET", "/api/projects")).body.projects;
  check("shared project is listed with its role", listed.length === 1 && listed[0].id === id && listed[0].role === "viewer");
  const allowed = [];
  for (const r of routes.filter((x) => x.method !== "GET" && !["POST ask", "POST export", "DELETE members/[userId]"].includes(x.name))) {
    const { status } = await call("ana", r.method, r.url, {});
    if (status !== 403) allowed.push(`${r.name}=${status}`);
  }
  check("viewer is refused by every changing endpoint", allowed.length === 0, allowed.join(", "));
  check("viewer cannot list share links or invites", (await call("ana", "GET", `${P}/share`)).status === 403 && (await call("ana", "GET", `${P}/invites`)).status === 403);

  /* ── commenter ── */
  const role = (who, r) => call("owner", "PATCH", `${P}/members/${idOf(who)}`, { role: r });
  await role("ana", "commenter");
  const comment = await call("ana", "POST", `${P}/comments`, { body: "From Ana" });
  check("commenter comments under their own name", comment.status === 201 && comment.body.comment.authorName === "ana");
  const ownerComment = (await call("owner", "POST", `${P}/comments`, { body: "From the owner" })).body.comment;
  check("commenter cannot delete someone else's comment", (await call("ana", "DELETE", `${P}/comments/${ownerComment.id}`)).status === 403);
  check("commenter can delete their own", (await call("ana", "DELETE", `${P}/comments/${comment.body.comment.id}`)).status === 200);
  check("commenter cannot screen", (await screen("ana", paperA, "include")).status === 403);

  /* ── screening ── */
  await role("ana", "editor");
  const forBen = await invite("editor");
  await call("ben", "POST", `/api/invites/${forBen.token}`);
  const one = await screen("ana", paperA, "include");
  check("one decision sets the result", one.body.decision.decision === "include" && !one.body.decision.conflict);
  const two = await screen("ben", paperA, "exclude", { reason: "Duplicate" });
  check("disagreement is a conflict", two.body.decision.conflict === true && two.body.decision.decision === "undecided");
  check("both decisions are kept", (await get("ana")).votes.filter((v) => v.paperId === paperA).length === 2);
  check("a conflict can't be settled as undecided", (await screen("owner", paperA, "undecided", { resolve: true })).status === 400);
  const settled = await screen("owner", paperA, "include", { resolve: true });
  check("conflict can be settled", settled.body.decision.decision === "include" && settled.body.decision.resolvedBy === "owner");
  check("re-saving the same decision does not reopen it", (await screen("ben", paperA, "exclude")).body.decision.resolvedBy === "owner");
  await screen("ana", paperB, "maybe");
  check("agreement is not a conflict", (await screen("ben", paperB, "maybe")).body.decision.decision === "maybe");
  check("a decision made before the team joined still counts", (await screen("ben", paperC, "exclude")).body.decision.conflict === true);

  /* ── assignment ── */
  const assign = (who, userId) => call(who, "PUT", `${P}/papers/${encodeURIComponent(paperA)}/assignee`, { userId });
  check("editor assigns a paper", (await assign("ben", idOf("ana"))).status === 200);
  check("papers can't be assigned to outsiders", (await assign("ben", idOf("outsider"))).status === 400);

  check("editor can re-analyse a paper", (await call("ben", "POST", `${P}/papers/${encodeURIComponent(paperA)}/reanalyze`)).status === 202);

  /* ── limits of an editor, leaving, removal, deletion ── */
  check("editor can edit project details", (await call("ben", "PATCH", P, { title: "Renamed by Ben" })).status === 200);
  check("editor cannot delete the project", (await call("ben", "DELETE", P)).status === 403);
  check("editor cannot remove others", (await call("ben", "DELETE", `${P}/members/${idOf("ana")}`)).status === 403);
  check("editor cannot raise anyone's role", (await call("ben", "PATCH", `${P}/members/${idOf("ben")}`, { role: "editor" })).status === 403);
  check("the owner cannot be removed", (await call("owner", "DELETE", `${P}/members/${idOf("owner")}`)).status === 400);
  await call("owner", "DELETE", `${P}/members/${idOf("ana")}`);
  check("removed member loses access at once", (await call("ana", "GET", P)).status === 404);
  check("removed member's list is empty", (await call("ana", "GET", "/api/projects")).body.projects.length === 0);
  const after = await get("owner");
  check("their assignments are cleared, their decisions kept", after.assignments.length === 0 && after.votes.some((v) => v.userName === "ana"));
  const unused = await invite("viewer");
  check("project deleted by owner", (await call("owner", "DELETE", P)).status === 200);
  check("deletion clears memberships", (await call("ben", "GET", "/api/projects")).body.projects.length === 0);
  check("deletion cancels open invites", (await call("outsider", "GET", `/api/invites/${unused.token}`)).status === 404);
} catch (e) {
  crash(e);
} finally {
  people?.stop();
}
finish();
