import assert from "node:assert/strict";
import { test } from "node:test";
import { app } from "./setup.mjs";

const { safeRedirect } = await app("lib/redirect");
const { authBypass } = await app("lib/auth-bypass");

test("redirects never leave the app", () => {
  for (const ok of ["/projects", "/projects/p_1?tab=review#x", "/invite/abc_-9", "/settings?billing=success"]) {
    assert.equal(safeRedirect(ok), ok);
  }
  const away = ["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "/\r\\evil.com", "/.//evil.com", "/x/..//evil.com", "https://evil.com", "javascript:alert(1)", "evil.com", "", null];
  for (const value of away) {
    const to = safeRedirect(value);
    assert.equal(new URL(to, "https://klarity.app").origin, "https://klarity.app", JSON.stringify(value));
    assert.ok(!/evil\.com/.test(to), JSON.stringify([value, to]));
  }
});

test("the bypass is refused next to real sign-in or real data", () => {
  const set = (env) => {
    for (const k of ["KLARITY_AUTH_DISABLED", "KLARITY_FIXTURES", "AMPLIFY_BACKEND_URL", "KLARITY_TABLE"]) delete process.env[k];
    Object.assign(process.env, env);
    return authBypass();
  };
  const flags = { KLARITY_AUTH_DISABLED: "1", KLARITY_FIXTURES: "1" };
  assert.equal(set(flags), true);
  assert.equal(set({ KLARITY_AUTH_DISABLED: "1" }), false);
  assert.equal(set({ ...flags, KLARITY_TABLE: "KlarityTable" }), false);
  assert.equal(set({ ...flags, AMPLIFY_BACKEND_URL: "https://x.backend.amplify.app" }), false);
});
