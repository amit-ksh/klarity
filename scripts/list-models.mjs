/*
 * List the models available to the key in .env.local.
 * Prints model ids only — never the key.
 *
 *   npm run models
 */
import fs from "node:fs";

const text = fs.readFileSync(".env.local", "utf8");
const env = Object.fromEntries(
  text
    .split(/\r?\n/)
    .filter((line) => /^[A-Za-z0-9_]+=/.test(line))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i), line.slice(i + 1).replace(/\r$/, "")];
    }),
);

if (!env.LLM_API_KEY) {
  console.error("LLM_API_KEY is empty in .env.local");
  process.exit(1);
}

const base = (env.LLM_BASE_URL ?? "https://api.fireworks.ai/inference/v1").replace(/\/$/, "");
const res = await fetch(`${base}/models`, {
  headers: { Authorization: `Bearer ${env.LLM_API_KEY}` },
});

const body = await res.json().catch(() => ({}));
const ids = (body.data ?? []).map((m) => m.id ?? m.name).filter(Boolean).sort();

if (!ids.length) {
  console.error(`No models returned (status ${res.status}).`);
  console.error(JSON.stringify(body).slice(0, 1000));
  process.exit(1);
}

for (const id of ids) console.log(id);
console.log(`\n${ids.length} models. Set LLM_MODEL in .env.local to one of these.`);
