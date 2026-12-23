/*
 * Security E2E: abuse and privacy checks, run against own servers on local storage.
 * Needs `npm run build` first.
 */
import { checker, startPeople } from "./lib/people.mjs";

const RUN = Date.now().toString(36);
const { check, crash, finish } = checker();
// "free" gets the real plan rules; the others count as Pro, like in the other suites.
const people = await startPeople(["owner", "free"], 4361, RUN, {}, {
  free: { KLARITY_BILLING_TEST: "1", FREE_PROJECTS_PER_MONTH: "3" },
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

  // Delete and start again until it stops.
  let started = 1;
  let last;
  for (let i = 0; i < 6; i++) {
    await call("free", "DELETE", `/api/projects/${current}`);
    last = await start(`Again ${i}`);
    if (last.status !== 201) break;
    started++;
    current = last.body.project.id;
  }
  check("deleting doesn't give a project back", started === 3 && last.status === 402, `${started} started, then ${last.status}`);
  check("the message says when to come back", /You can start another on \d+ \w+/.test(last.body.error ?? ""), last.body.error);
}

try {
  await projectLimits();
  const id = await newProject("owner");
  await images(id);
} catch (e) {
  crash(e);
} finally {
  people.stop();
}
finish();
