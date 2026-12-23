/*
 * Security E2E: abuse and privacy checks, run against own servers on local storage.
 * Needs `npm run build` first.
 */
import { checker, startPeople } from "./lib/people.mjs";

const RUN = Date.now().toString(36);
const { check, crash, finish } = checker();
const people = await startPeople(["owner"], 4361, RUN);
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

try {
  const id = await newProject("owner");
  await images(id);
} catch (e) {
  crash(e);
} finally {
  people.stop();
}
finish();
