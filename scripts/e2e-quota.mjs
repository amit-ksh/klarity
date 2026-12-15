/*
 * Quota test — start the app with MAX_ACTIVE_PROJECTS=1 MAX_PROJECTS_PER_DAY=0 first:
 *
 *   KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 MAX_ACTIVE_PROJECTS=1 MAX_PROJECTS_PER_DAY=0 npm run start
 *   npm run test:e2e:quota
 */
const BASE = process.env.BASE_URL ?? "http://localhost:4317";
let passed = 0;
let failed = 0;

const check = (name, cond, detail = "") => {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
};

async function post(n) {
  const res = await fetch(`${BASE}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: `Quota test ${n}`,
      question: "Does chronic microplastic exposure drive neuroinflammation in mammals?",
    }),
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

async function main() {
  console.log("\nQuota protection\n");
  const first = await post(1);
  check("first project created", first.status === 201, `${first.status} ${JSON.stringify(first.json)}`);

  const second = await post(2);
  check("second project blocked with 429", second.status === 429, `${second.status} ${JSON.stringify(second.json)}`);
  check(
    "error explains the active-project limit",
    /active projects/i.test(second.json.error ?? ""),
    second.json.error,
  );

  if (first.json.project?.id) {
    const removed = await fetch(`${BASE}/api/projects/${first.json.project.id}`, { method: "DELETE" });
    check("cleanup delete", removed.status === 200, String(removed.status));
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
