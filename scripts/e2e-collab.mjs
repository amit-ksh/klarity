/*
 * Collaboration & research integrity E2E — share links, guest/owner comments,
 * retraction checks (OpenAlex fixture mode) and pre-submission checks.
 * Run against a local server with KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1.
 */
import { chromium } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:4317";
const executablePath =
  process.env.CHROME_PATH ??
  `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1259\\chrome-win64\\chrome.exe`;

let passed = 0;
let failed = 0;
const check = (name, ok, detail = "") => {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
};

async function api(path, init) {
  const res = await fetch(BASE + path, init);
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { res, body };
}
const json = (path, data, method = "POST") =>
  api(path, {
    method,
    headers: { "Content-Type": "application/json", Origin: BASE },
    body: JSON.stringify(data),
  });

async function waitFor(fn, label, timeout = 120_000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await fn();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 1_500));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

const RETRACTED_BIB = `@article{retr2020,
  title = {Retracted study of microplastics and memory},
  author = {Doe, Jane},
  year = {2020},
  journal = {Journal of Test Studies}
}`;

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
await page.addInitScript(() => { try { localStorage.setItem("klarity.onboarding.v1", "1"); } catch {} });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));

let projectId;
let token;
try {
  console.log(`\nCollaboration & integrity E2E — ${BASE}\n`);

  const created = await json("/api/projects", {
    title: `Collaboration ${Date.now()}`,
    question: "How does retrieval-augmented generation affect factual accuracy in academic writing?",
  });
  projectId = created.body?.project?.id;
  check("project created", created.res.status === 201 && Boolean(projectId));

  await waitFor(async () => {
    const { body } = await api(`/api/projects/${projectId}`);
    return body?.project?.status === "awaiting-approval" ? body : null;
  }, "discovery");
  await json(`/api/projects/${projectId}/approve`, {});
  const ready = await waitFor(async () => {
    const { body } = await api(`/api/projects/${projectId}`);
    return body?.project?.status === "ready" ? body : null;
  }, "synthesis");

  check(
    "bundle exposes collaboration & integrity fields",
    Array.isArray(ready.shareLinks) && Array.isArray(ready.comments) && Array.isArray(ready.integrity),
  );

  // 1 · Import a paper whose title marks it as retracted (fixture integrity mode)
  const imp = await json(`/api/projects/${projectId}/papers/import`, {
    format: "bibtex",
    text: RETRACTED_BIB,
  });
  check("retracted reference imported", imp.res.status === 201 && imp.body?.imported === 1);
  const retractedPaper = (imp.body?.papers ?? imp.body?.created ?? [])[0] ?? null;
  const bundleAfterImport = (await api(`/api/projects/${projectId}`)).body;
  const importedPaper = bundleAfterImport.papers.find((p) => p.title.includes("Retracted study"));
  check("imported paper in library", Boolean(importedPaper));

  // 2 · Integrity checks
  const integRun = await json(`/api/projects/${projectId}/integrity`, { force: true });
  const integ = integRun.body?.integrity ?? [];
  check("integrity check runs", integRun.res.status === 200 && integ.length === bundleAfterImport.papers.length, `${integRun.res.status} ${integ.length}`);
  const retractedResult = integ.find((r) => r.paperId === importedPaper?.id);
  check(
    "retracted paper flagged",
    Boolean(retractedResult) && retractedResult.status === "retracted" && retractedResult.retracted === true,
    JSON.stringify(retractedResult),
  );
  check(
    "local metadata flags attached",
    (retractedResult?.flags ?? []).includes("missing-doi") &&
      !(retractedResult?.flags ?? []).includes("missing-metadata"),
    JSON.stringify(retractedResult?.flags),
  );
  const clearResult = integ.find((r) => r.paperId !== importedPaper?.id);
  check("normal paper clear", clearResult?.status === "clear" && clearResult.retracted === false, JSON.stringify(clearResult));
  const integGet = await api(`/api/projects/${projectId}/integrity`);
  check("integrity results cached", integGet.res.status === 200 && integGet.body?.integrity?.length === integ.length);

  // 3 · Share link
  const createdLink = await json(`/api/projects/${projectId}/share`, { allowComments: true });
  token = createdLink.body?.shareLink?.token;
  check("share link created", createdLink.res.status === 201 && typeof token === "string" && token.length >= 16, `${createdLink.res.status} ${token}`);
  const shareGet = await api(`/api/projects/${projectId}/share`);
  check("share links listed", shareGet.body?.shareLinks?.length === 1);

  const publicGet = await api(`/api/share/${token}`);
  const shared = publicGet.body?.project;
  check("public share returns project", publicGet.res.status === 200 && shared?.project?.title === bundleAfterImport.project.title);
  check(
    "private workspace data stripped from share",
    shared &&
      shared.notes === undefined &&
      shared.log === undefined &&
      shared.monitor === undefined &&
      shared.insights === undefined &&
      shared.shareLinks === undefined &&
      shared.screening === undefined &&
      shared.project.ownerId === undefined,
    JSON.stringify(Object.keys(shared ?? {})),
  );
  check("share includes review and figures data", Boolean(shared?.review?.markdown) && Array.isArray(shared?.figures));
  check("share includes integrity notice data", (shared?.integrity ?? []).some((r) => r.retracted));
  check("bad token rejected", (await api(`/api/share/not-a-real-token-000000`)).res.status === 404);

  // 4 · Image figure served through the public share route
  const imgForm = new FormData();
  imgForm.set("title", "Shared structure");
  imgForm.set("caption", "Visible to share-link visitors.");
  imgForm.set("file", new Blob([PNG_1X1], { type: "image/png" }), "structure.png");
  const uploadRes = await fetch(`${BASE}/api/projects/${projectId}/figures/upload`, {
    method: "POST",
    headers: { Origin: BASE },
    body: imgForm,
  });
  const uploadBody = await uploadRes.json().catch(() => ({}));
  const imageId = uploadBody?.figure?.id;
  check("image figure uploaded", uploadRes.status === 201 && Boolean(imageId));
  const sharedImg = await fetch(`${BASE}/api/share/${token}/figures/${imageId}/image`);
  const sharedImgBytes = Buffer.from(await sharedImg.arrayBuffer());
  check(
    "share image served",
    sharedImg.status === 200 && sharedImg.headers.get("content-type") === "image/png" && sharedImgBytes.equals(PNG_1X1),
    String(sharedImg.status),
  );

  // 5 · Guest comment via share link
  const guest = await json(`/api/share/${token}/comments`, {
    authorName: "Dr. Reviewer",
    body: "Check the sample size in the abstract.",
    target: "general",
    targetId: null,
  });
  check("guest comment accepted", guest.res.status === 201 && guest.body?.comment?.authorName === "Dr. Reviewer", JSON.stringify(guest.body)?.slice(0, 120));
  check("guest comment hides internal account id", guest.body?.comment && !("authorId" in guest.body.comment));
  const guestCommentId = guest.body?.comment?.id;
  const guestInvalid = await json(`/api/share/${token}/comments`, {
    authorName: "",
    body: "",
    target: "general",
    targetId: null,
  });
  check("empty guest comment rejected", guestInvalid.res.status === 400, String(guestInvalid.res.status));

  const ownerBundle1 = (await api(`/api/projects/${projectId}`)).body;
  const guestInOwner = ownerBundle1.comments.find((c) => c.id === guestCommentId);
  check("guest comment visible in workspace", guestInOwner?.authorId === null && guestInOwner?.body.includes("sample size"));
  const publicAfter = (await api(`/api/share/${token}`)).body?.project;
  check("guest comment visible on share", (publicAfter?.comments ?? []).some((c) => c.id === guestCommentId));

  // 6 · Owner comment
  const ownerComment = await json(`/api/projects/${projectId}/comments`, {
    target: "review",
    targetId: null,
    body: "Address the reviewer point in the limitations.",
  });
  check(
    "owner comment created",
    ownerComment.res.status === 201 && ownerComment.body?.comment?.authorId === "demo-user" && Boolean(ownerComment.body?.comment?.authorName),
    JSON.stringify(ownerComment.body)?.slice(0, 120),
  );
  const ownerCommentId = ownerComment.body?.comment?.id;

  // 7 · Toggle comments off/on
  const off = await json(`/api/projects/${projectId}/share`, { token, allowComments: false }, "PATCH");
  check("comments disabled on link", off.res.status === 200 && off.body?.shareLink?.allowComments === false);
  const blockedGuest = await json(`/api/share/${token}/comments`, {
    authorName: "Late Reviewer",
    body: "Should be rejected.",
    target: "general",
    targetId: null,
  });
  check("guest comment rejected when disabled", blockedGuest.res.status === 403, String(blockedGuest.res.status));
  const on = await json(`/api/projects/${projectId}/share`, { token, allowComments: true }, "PATCH");
  check("comments re-enabled", on.res.status === 200 && on.body?.shareLink?.allowComments === true);

  // 8 · Owner deletes guest comment
  const delComment = await api(`/api/projects/${projectId}/comments/${guestCommentId}`, {
    method: "DELETE",
    headers: { Origin: BASE },
  });
  check("owner deletes guest comment", delComment.res.status === 200);
  const ownerBundle2 = (await api(`/api/projects/${projectId}`)).body;
  check(
    "deleted comment removed",
    !ownerBundle2.comments.some((c) => c.id === guestCommentId) && ownerBundle2.comments.some((c) => c.id === ownerCommentId),
  );

  // 9 · Draft the manuscript, then check the pre-submission panel
  const paperReq = await json(`/api/projects/${projectId}/paper`, {});
  check("manuscript requested", paperReq.res.status === 200, String(paperReq.res.status));
  await waitFor(async () => {
    const { body } = await api(`/api/projects/${projectId}`);
    return body?.manuscript?.markdown ? body : null;
  }, "manuscript");

  // 10 · Browser UI — workspace tabs + public share page
  await page.goto(`${BASE}/projects/${projectId}?tab=integrity`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForSelector("text=Research integrity checks", { timeout: 30_000 });
  await page.waitForSelector("text=Per-paper results", { timeout: 10_000 });
  await page.waitForSelector("text=Retracted", { timeout: 10_000 });
  check("integrity tab renders retracted flag", true);

  await page.goto(`${BASE}/projects/${projectId}?tab=share`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForSelector("text=Share links", { timeout: 30_000 });
  await page.waitForSelector("text=Address the reviewer point in the limitations.", { timeout: 10_000 });
  const urlValue = await page.locator("input[aria-label='Share link URL']").first().inputValue();
  check("share tab shows link URL and owner comment", urlValue.includes(`/share/${token}`), urlValue);
  check("share tab marks owner comment", (await page.locator("text=via share link").count()) === 0);

  await page.goto(`${BASE}/projects/${projectId}?tab=paper`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForSelector("text=Pre-submission checks", { timeout: 30_000 });
  const preflightText = await page.locator("ul[aria-label='Pre-submission checks']").innerText();
  check(
    "pre-submission checks flag retracted reference",
    preflightText.includes("No retracted or parody references") && preflightText.includes("flagged"),
    preflightText.slice(0, 200),
  );
  check(
    "pre-submission checks include screening, citations, figures, dataset",
    ["Screening complete", "Citations resolve to sources", "Figures numbered and captioned", "Dataset and statistics"].every((s) => preflightText.includes(s)),
  );
  check("manual checklist still present", (await page.locator("text=Manual checklist").count()) > 0);

  // 11 · Public share page (browser)
  await page.goto(`${BASE}/share/${token}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForSelector("text=Shared project ·", { timeout: 30_000 });
  await page.waitForSelector("text=Address the reviewer point in the limitations.", { timeout: 10_000 });
  check("share page renders project and comments", true);
  const shareText = await page.locator("body").innerText();
  check(
    "share page shows integrity notice and retracted reference",
    shareText.includes("flagged as retracted or parody") && shareText.includes("Retracted"),
  );
  check("share page hides private tabs", !shareText.includes("Pipeline") && !shareText.includes("Monitor"));

  // Guest posts a comment through the UI (wait for hydration first)
  await page.waitForLoadState("networkidle");
  await page.fill("input[aria-label='Your name']", "Supervisor");
  await page.fill("textarea[aria-label='Comment']", "Please add the missing control group.");
  await page.getByRole("button", { name: "Post comment" }).click();
  await page.waitForSelector("text=Please add the missing control group.", { timeout: 15_000 });
  check("guest comment posted from share page", true);

  // 12 · Revoke link
  const revoked = await api(`/api/projects/${projectId}/share?token=${encodeURIComponent(token)}`, {
    method: "DELETE",
    headers: { Origin: BASE },
  });
  check("share link revoked", revoked.res.status === 200);
  check("revoked link returns 404", (await api(`/api/share/${token}`)).res.status === 404);
  const pageAfterRevoke = await fetch(`${BASE}/share/${token}`);
  check("revoked share page 404s", pageAfterRevoke.status === 404, String(pageAfterRevoke.status));

  check("no browser page errors", pageErrors.length === 0, pageErrors.slice(0, 2).join(" | "));
} catch (e) {
  failed++;
  console.error(`\nE2E error: ${e?.message ?? e}`);
} finally {
  await browser.close();
  if (projectId) {
    await fetch(`${BASE}/api/projects/${projectId}`, { method: "DELETE", headers: { Origin: BASE } }).catch(() => {});
  }
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
