/*
 * Several signed-in people for E2E tests. The auth bypass fixes one user per process,
 * so each person gets their own production server on the same local store.
 * Needs `npm run build` first.
 */
import { spawn } from "node:child_process";

/** `env` adds settings for every server; `envOf` for one person's. */
export async function startPeople(names, firstPort, run, env = {}, envOf = {}) {
  const servers = [];
  const idOf = (who) => `e2e-${who}-${run}`;
  const base = (who) => `http://localhost:${firstPort + names.indexOf(who)}`;
  const stop = () => servers.forEach((s) => s.kill());

  async function start(who) {
    const port = String(firstPort + names.indexOf(who));
    servers.push(
      spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", port], {
        stdio: process.env.E2E_LOG ? "inherit" : "ignore",
        env: {
          ...process.env,
          KLARITY_TABLE: "", // never touch a real table
          KLARITY_RUNTIME: "inline",
          KLARITY_FIXTURES: "1",
          KLARITY_AUTH_DISABLED: "1",
          LLM_API_KEY: "",
          MAX_PROJECTS_PER_DAY: "0",
          MAX_ACTIVE_PROJECTS: "0",
          KLARITY_DEMO_USER_ID: idOf(who),
          KLARITY_DEMO_USER_NAME: who,
          ...env,
          ...envOf[who],
        },
      }),
    );
    for (let i = 0; i < 120; i++) {
      const health = await fetch(`${base(who)}/api/health`).then((r) => r.json()).catch(() => null);
      if (health) {
        if (health.storage && health.storage !== "local-files") throw new Error("refusing to run against a real table");
        return;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error("server did not start (run `npm run build` first)");
  }

  /** A plain fetch, for headers and form data. */
  const raw = (who, url, init) => fetch(base(who) + url, init);

  async function call(who, method, url, body) {
    const res = await fetch(base(who) + url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  }

  /** Poll a project until `done(bundle)` holds. */
  async function until(who, id, done, label) {
    for (let i = 0; i < 160; i++) {
      const { body } = await call(who, "GET", `/api/projects/${id}`);
      if (body.project?.status === "failed") throw new Error(body.project.error);
      if (body.project && done(body)) return body;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`timed out waiting for ${label}`);
  }

  try {
    await Promise.all(names.map(start));
  } catch (e) {
    stop();
    throw e;
  }
  return { idOf, call, raw, until, stop };
}

export function checker() {
  let passed = 0;
  let failed = 0;
  return {
    check(name, ok, detail = "") {
      if (ok) {
        passed++;
        console.log(`  PASS  ${name}`);
      } else {
        failed++;
        console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
      }
    },
    crash(e) {
      failed++;
      console.error("\nE2E crashed:", e);
    },
    finish() {
      console.log(`\n${passed} passed, ${failed} failed`);
      process.exit(failed ? 1 : 0);
    },
  };
}
