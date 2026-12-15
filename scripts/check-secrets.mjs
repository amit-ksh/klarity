#!/usr/bin/env node
/**
 * Presence check for integration secrets. Prints only variable names and
 * configured/missing status — never values.
 *
 * Usage: npm run check:secrets
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const files = [".env", ".env.local"];

const values = new Map();
for (const file of files) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) continue;
  for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values.set(match[1], value);
  }
}

const env = (key) => process.env[key] ?? values.get(key) ?? "";
const set = (key) => env(key).trim().length > 0;

const groups = [
  {
    title: "Clerk (email login)",
    required: ["NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"],
  },
  {
    title: "Paddle (billing)",
    required: [
      "PADDLE_API_KEY",
      "NEXT_PUBLIC_PADDLE_CLIENT_TOKEN",
      "PADDLE_WEBHOOK_SECRET",
      "PADDLE_PRO_MONTHLY_PRICE_ID",
      "PADDLE_PRO_ANNUAL_PRICE_ID",
    ],
    optional: ["PADDLE_PRO_PRODUCT_ID", "PADDLE_ENV", "NEXT_PUBLIC_PADDLE_ENV"],
  },
  {
    title: "Core runtime (optional)",
    required: [],
    optional: [
      "LLM_API_KEY",
      "OPENALEX_API_KEY",
      "INNGEST_EVENT_KEY",
      "INNGEST_SIGNING_KEY",
      "KLARITY_TABLE",
      "AWS_REGION",
    ],
  },
  {
    title: "Analytics (optional)",
    required: [],
    optional: ["NEXT_PUBLIC_POSTHOG_KEY", "NEXT_PUBLIC_POSTHOG_HOST"],
  },
];

let failures = 0;

for (const group of groups) {
  console.log(`\n${group.title}`);
  for (const key of group.required) {
    const ok = set(key);
    if (!ok) failures++;
    console.log(`  ${ok ? "✓" : "✗"} ${key}${ok ? "" : " (missing)"}`);
  }
  for (const key of group.optional ?? []) {
    console.log(`  ${set(key) ? "✓" : "·"} ${key}${set(key) ? "" : " (not set)"}`);
  }
}

const clerkPk = env("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
const clerkSk = env("CLERK_SECRET_KEY");
if (clerkPk && clerkSk) {
  const pkTest = clerkPk.startsWith("pk_test_");
  const skTest = clerkSk.startsWith("sk_test_");
  if (pkTest !== skTest) {
    failures++;
    console.log("\n✗ Clerk key mismatch: publishable and secret keys are from different environments.");
  } else {
    console.log(`\n· Clerk environment: ${pkTest ? "development (test keys)" : "production"}`);
  }
}

const paddleEnv = env("PADDLE_ENV") || env("NEXT_PUBLIC_PADDLE_ENV") || "sandbox";
const paddleApi = env("PADDLE_API_KEY");
if (paddleApi) {
  const sandboxKey = paddleApi.startsWith("pdl_sdbx_");
  const liveKey = paddleApi.startsWith("pdl_live_");
  if (paddleEnv === "sandbox" && liveKey) {
    failures++;
    console.log("\n✗ Paddle key mismatch: PADDLE_ENV=sandbox but the API key is a live key.");
  } else if (paddleEnv === "production" && sandboxKey) {
    failures++;
    console.log("\n✗ Paddle key mismatch: PADDLE_ENV=production but the API key is a sandbox key.");
  }
}

if (env("PADDLE_ENV") && env("NEXT_PUBLIC_PADDLE_ENV") && env("PADDLE_ENV") !== env("NEXT_PUBLIC_PADDLE_ENV")) {
  failures++;
  console.log("\n✗ PADDLE_ENV and NEXT_PUBLIC_PADDLE_ENV must match.");
}

console.log(
  failures
    ? `\n${failures} required secret${failures === 1 ? "" : "s"} missing or misconfigured.`
    : "\nAll required secrets are present.",
);
process.exit(failures ? 1 : 0);
