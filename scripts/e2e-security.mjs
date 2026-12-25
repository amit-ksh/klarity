/*
 * Security E2E: abuse and privacy checks, run against own servers on local storage.
 * Needs `npm run build` first.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { checker, startPeople } from "./lib/people.mjs";

const RUN = Date.now().toString(36);
const { check, crash, finish } = checker();
// "free" gets the real plan rules; the others count as Pro, like in the other suites.
// "free2" is the same person on another server.
const FREE = {
  KLARITY_BILLING_TEST: "1",
  FREE_PROJECTS_PER_MONTH: "3",
  AI_DAILY_ALLOWANCE_FREE: "12",
  KLARITY_DEMO_USER_ID: `e2e-free-${RUN}`,
  KLARITY_DEMO_USER_EMAIL: `free-${RUN}@example.test`,
};
const people = await startPeople(["owner", "free", "free2", "visitor"], 4371, RUN, {}, {
  free: FREE,
  free2: FREE,
  visitor: { KLARITY_AUTH_DISABLED: "0" }, // not signed in
});
const { call, until, raw } = people;

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const SVG = '<?xml version="1.0"?><!-- drawing --><svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>';

async function newProject(who, title = "Security test") {
  const { status, body } = await call(who, "POST", "/api/projects", {
    title,
    question: "Does chronic microplastic exposure drive neuroinflammation in mammals?",
  });
  if (status !== 201) throw new Error(`project not created: ${status} ${JSON.stringify(body)}`);
  await until(who, body.project.id, (b) => b.project.status === "awaiting-approval", "library");
  return body.project.id;
}

async function accountData() {
  console.log("\nMy data");
  const res = await raw("free", "/api/account/export");
  const data = await res.json();
  check("the download is complete JSON", data.projects.length === 1 && data.projects[0].papers.length === 25, `${data.projects?.length}`);
  check("and is saved as a file", /attachment; filename="klarity-data-/.test(res.headers.get("content-disposition") ?? ""));
  const { activity } = (await call("free", "GET", "/api/account/activity")).body;
  const events = activity.map((e) => e.event);
  check("activity lists starts, deletions and the download", ["account.exported", "project.deleted", "project.created"].every((e) => events.includes(e)), events.join());
  check("deleting needs confirmation", (await call("free", "DELETE", "/api/account", {})).status === 400);
  const other = await raw("free", "/api/account", { method: "DELETE", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body: '{"confirm":"delete my account"}' });
  check("another site can't do it", other.status === 403, String(other.status));
  const gone = await call("free", "DELETE", "/api/account", { confirm: "delete my account" });
  check("the account is deleted", gone.status === 200, JSON.stringify(gone.body));
  check("with its projects", (await call("free", "GET", "/api/projects")).body.projects.length === 0);
  const again = await call("free", "POST", "/api/projects", { title: "Fresh start", question: "Does chronic microplastic exposure harm memory?" });
  check("signing up again doesn't restore the limit", again.status === 402, String(again.status));
}

const file = (pk, sk) => `.data/${Buffer.from(pk).toString("base64url")}/${Buffer.from(sk).toString("base64url")}.json`;

async function contentLimits() {
  console.log("\nContent limits and open endpoints");
  const id = await newProject("owner", "Limits");
  const link = async (url) => {
    const title = `Linked ${url}`;
    await call("owner", "POST", `/api/projects/${id}/explore`, { papers: [{ id: `x${title.length}`, source: "openalex", title, url }] });
    return (await call("owner", "GET", `/api/projects/${id}`)).body.papers.find((p) => p.title === title)?.url;
  };
  check("only web links are kept", (await link("javascript:alert(1)")) === null && (await link("https://doi.org/10.1/x")) === "https://doi.org/10.1/x");
  for (let i = 0; i < 100; i++) writeFileSync(file(`P#${id}`, `FIGURE#filler${i}`), JSON.stringify({ id: `filler${i}`, createdAt: "" }));
  const figure = await call("owner", "POST", `/api/projects/${id}/figures`, { kind: "molecule", title: "One more", source: "CCO" });
  check("a full project takes no more figures", figure.status === 409 && figure.body.code === "content_limit", String(figure.status));
  await call("owner", "DELETE", `/api/projects/${id}`);

  const get = (path, init) => raw("visitor", path, init);
  const open = await Promise.all(["/api/projects", "/api/billing", "/api/pubchem?query=aspirin", "/api/notifications", "/api/connections", "/api/profile/avatar"].map((p) => get(p).then((r) => r.status)));
  check("signed-out visitors get 401 everywhere", open.every((s) => s === 401), open.join());
  const ask = await get("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"question":"hello"}' });
  check("and can't use the AI", ask.status === 401, String(ask.status));
  check("the health check gives nothing away", JSON.stringify(await (await get("/api/health")).json()) === '{"ok":true}');
  check("voice input is allowed on our own pages", (await get("/")).headers.get("permissions-policy")?.includes("microphone=(self)"));
}

async function shareLinks(id) {
  console.log("\nShare links");
  const rows = Array.from({ length: 8 }, (_, i) => `g${i % 2},${i},patient-${i}`).join("\n");
  await call("owner", "POST", `/api/projects/${id}/dataset`, { filename: "secret-study.csv", text: `group,score,name\n${rows}` });
  const make = async (body) => (await call("owner", "POST", `/api/projects/${id}/share`, body)).body.shareLink;
  const link = await make({ permission: "comment" });
  const days = (Date.parse(link.expiresAt) - Date.now()) / 86_400_000;
  check("new links expire after 90 days", days > 89 && days <= 90, link.expiresAt);
  check("a link can be made without an end date", (await make({ permission: "read", expiresInDays: null })).expiresAt === null);
  const view = async () => (await call("owner", "GET", `/api/share/${link.token}`)).body;
  check("no dataset without a chart that uses it", (await view()).project.dataset === null);
  await call("owner", "POST", `/api/projects/${id}/figures`, { kind: "chart", title: "Scores", source: JSON.stringify({ type: "bar", x: "group", y: "score" }) });
  const text = JSON.stringify(await view());
  check("a chart sends its own columns", JSON.stringify(JSON.parse(text).project.dataset.sample[1]) === '{"group":"g1","score":1}', text.slice(0, 80));
  check("and nothing else of the file", !text.includes("patient-") && !text.includes("secret-study"));

  // Guests: 100 comments a day for the whole link, whatever address they claim.
  const comment = (n) =>
    raw("owner", `/api/share/${link.token}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": `10.1.${n >> 6}.${n & 63}` },
      body: JSON.stringify({ authorName: "Guest", body: `Comment ${n}` }),
    }).then((r) => r.status);
  const statuses = [];
  for (let n = 0; n < 110; n += 22) statuses.push(...(await Promise.all(Array.from({ length: 22 }, (_, i) => comment(n + i)))));
  const posted = statuses.filter((s) => s === 201).length;
  check("a link takes 100 comments a day", posted === 100 && statuses.filter((s) => s === 429).length === 10, String(posted));

  // Move the expiry into the past, as time would.
  for (const f of [file(`SHARE#${link.token}`, "META"), file(`P#${id}`, `SHARE#${link.token}`)]) {
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), expiresAt: new Date(Date.now() - 1000).toISOString() }));
  }
  const gone = await Promise.all(
    ["", "/comments"].map((p) => raw("owner", `/api/share/${link.token}${p}`).then((r) => r.status)).concat(raw("owner", `/share/${link.token}`).then((r) => r.status)),
  );
  check("an expired link stops working everywhere", gone.join() === "404,404,404", gone.join());
  check("and can still be removed", (await call("owner", "DELETE", `/api/projects/${id}/share?token=${link.token}`)).status === 200);
}

async function images(id) {
  console.log("\nUploaded images");
  const upload = async (content, type, name) => {
    const form = new FormData();
    form.set("title", name);
    form.set("file", new Blob([content], { type }), name);
    const res = await raw("owner", `/api/projects/${id}/figures/upload`, { method: "POST", body: form });
    return { status: res.status, figure: (await res.json()).figure };
  };
  const svg = await upload(SVG, "image/svg+xml", "drawing.svg");
  const { body } = await call("owner", "POST", `/api/projects/${id}/share`, { permission: "read" });
  for (const [label, url] of [
    ["workspace", `/api/projects/${id}/figures/${svg.figure?.id}/image`],
    ["share link", `/api/share/${body.shareLink?.token}/figures/${svg.figure?.id}/image`],
  ]) {
    const res = await raw("owner", url);
    const csp = res.headers.get("content-security-policy") ?? "";
    check(`${label}: image served`, res.status === 200 && res.headers.get("content-type") === "image/svg+xml", String(res.status));
    check(`${label}: image is sandboxed`, /(^|; )sandbox(;|$)/.test(csp) && csp.includes("default-src 'none'") && !csp.includes("script-src"), csp);
    check(`${label}: type can't be guessed`, res.headers.get("x-content-type-options") === "nosniff");
  }
  check("pages keep the normal policy", (await raw("owner", "/")).headers.get("content-security-policy")?.includes("script-src 'self'"));
  const png = await upload(PNG, "image/svg+xml", "mislabelled.svg");
  check("type comes from the file, not the browser", png.figure?.mime === "image/png", png.figure?.mime);
  check("HTML named .png is refused", (await upload("<html><script>1</script></html>", "image/png", "x.png")).status === 415);
  check("text before the drawing is refused", (await upload(`hello ${SVG}`, "image/svg+xml", "x.svg")).status === 415);
}

async function projectLimits() {
  console.log("\nProject limits (Free account)");
  const start = (title) =>
    call("free", "POST", "/api/projects", { title, question: "Does chronic microplastic exposure harm memory in mammals?" });
  const together = await Promise.all([1, 2, 3, 4, 5].map((n) => start(`Parallel ${n}`)));
  const made = together.filter((r) => r.status === 201);
  check("five requests at once make one project", made.length === 1, together.map((r) => r.status).join());
  let current = made[0].body.project.id;
  const second = await start("Second");
  check("a second project needs Pro", second.status === 402 && second.body.code === "upgrade_required", String(second.status));

  for (const title of ["Second try", "Third try"]) {
    await call("free", "DELETE", `/api/projects/${current}`);
    const next = await start(title);
    check(`${title.toLowerCase()} after deleting`, next.status === 201, String(next.status));
    current = next.body.project?.id;
  }
  return async () => {
    await call("free", "DELETE", `/api/projects/${current}`);
    const last = await start("One too many");
    check("deleting doesn't give a project back", last.status === 402 && last.body.code === "upgrade_required", String(last.status));
    check("the message says when to come back", /You can start another on \d+ \w+/.test(last.body.error ?? ""), last.body.error);
  };
}

async function aiAllowance() {
  console.log("\nAI allowance (Free account, 12 a day)");
  const project = (await call("free", "GET", "/api/projects")).body.projects[0];
  await until("free", project.id, (b) => b.project.status === "awaiting-approval", "library");
  const paper = (await call("free", "GET", `/api/projects/${project.id}`)).body.papers[0];
  const ask = (n) =>
    raw(n % 2 ? "free" : "free2", n % 3 ? "/api/ask" : `/api/projects/${project.id}/ask`, {
      method: "POST",
      // A made-up address each time.
      headers: { "Content-Type": "application/json", "X-Forwarded-For": `10.0.0.${n}` },
      body: JSON.stringify({ question: "What about microplastics?" }),
    });
  const answers = await Promise.all(Array.from({ length: 20 }, (_, n) => ask(n)));
  const ok = answers.filter((r) => r.status === 200).length;
  check("12 answers from 20 parallel questions, two servers, 20 addresses", ok === 12, `${ok} answered`);
  const refused = answers.find((r) => r.status === 429);
  check("says when to come back", Number(refused?.headers.get("retry-after")) > 0 && /midnight UTC/.test((await refused?.json())?.error));
  const again = await call("free", "POST", `/api/projects/${project.id}/papers/${paper.id}/reanalyze`, {});
  check("re-analysis counts too", again.status === 429 && again.body.code === "ai_limit", String(again.status));
  const note = await call("free", "POST", `/api/projects/${project.id}/notes`, { text: "Keep this note", kind: "note" });
  check("notes are still saved", note.status === 201, `${note.status} ${JSON.stringify(note.body).slice(0, 120)}`);
  const approve = await call("free", "POST", `/api/projects/${project.id}/approve`, {});
  check("the first review is part of the project", approve.status === 200, String(approve.status));
  const { body } = await call("free", "GET", "/api/billing");
  check("settings show the use", body.usage?.ai.used === 12 && body.usage?.ai.limit === 12 && body.usage?.projects.used === 3, JSON.stringify(body.usage));
}

async function libraryLimit() {
  console.log("\nLibrary limit (Free account, 25 papers)");
  const { id } = (await call("free", "GET", "/api/projects")).body.projects[0];
  await until("free", id, (b) => b.project.status === "ready", "review");
  const papers = async () => (await call("free", "GET", `/api/projects/${id}`)).body.papers.length;
  const before = await papers();
  const send = (tag, count) =>
    call("free", "POST", `/api/projects/${id}/papers/import`, {
      format: "bibtex",
      text: Array.from({ length: count }, (_, i) => `@article{${tag}${i},\n  title = {Reference ${tag} ${i}},\n  author = {Doe, Jane},\n  year = {2020}\n}`).join("\n"),
    });
  const both = await Promise.all([send("a", 10), send("b", 10)]);
  const after = await papers();
  check("two imports at once stop at 25", after === 25, `${before} before, ${after} after`);
  check("says how many were left out", both.reduce((n, r) => n + (r.body.overLimit ?? 0), 0) === before + 20 - 25, JSON.stringify(both.map((r) => r.body.overLimit)));
  const full = await send("c", 1);
  check("a full library asks for Pro", full.status === 402 && full.body.code === "upgrade_required", String(full.status));
  const explore = await call("free", "POST", `/api/projects/${id}/explore`, { papers: [{ id: "W1", source: "openalex", title: "Another paper" }] });
  check("Explore respects it too", explore.status === 402, String(explore.status));
}

try {
  const oneMore = await projectLimits();
  await aiAllowance();
  await libraryLimit();
  await accountData();
  await oneMore();
  await contentLimits();
  const id = await newProject("owner");
  await images(id);
  await shareLinks(id);
} catch (e) {
  crash(e);
} finally {
  people.stop();
}
finish();
