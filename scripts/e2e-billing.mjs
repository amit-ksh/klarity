/**
 * Billing E2E against a local server with KLARITY_AUTH_DISABLED=1.
 * Creates a Paddle sandbox transaction, signs webhook events, and checks entitlements.
 */
import crypto from "node:crypto";
import fs from "node:fs";

const BASE = process.env.KLARITY_BASE ?? "http://localhost:4317";
const origin = { Origin: BASE };
let passed = 0;
let failed = 0;

function check(name, ok, detail = "") {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function envValue(key) {
  const text = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match?.[1] === key) {
      let value = match[2].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      return value;
    }
  }
  return "";
}

async function get(path) {
  const res = await fetch(`${BASE}${path}`);
  return { res, body: await res.json().catch(() => ({})) };
}

async function post(path, body, headers = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...origin, ...headers },
    body: JSON.stringify(body),
  });
  return { res, body: await res.json().catch(() => ({})) };
}

function sign(body, secret) {
  const ts = Math.floor(Date.now() / 1000);
  const h1 = crypto.createHmac("sha256", secret).update(`${ts}:${body}`).digest("hex");
  return `ts=${ts};h1=${h1}`;
}

function subscriptionEvent(type, status, id) {
  const now = new Date();
  const end = new Date(now);
  end.setMonth(end.getMonth() + 1);
  return {
    event_id: `evt_test_${crypto.randomUUID()}`,
    event_type: type,
    occurred_at: now.toISOString(),
    notification_id: "ntf_test",
    data: {
      id,
      status,
      customer_id: "ctm_test_klarity",
      currency_code: "USD",
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      started_at: now.toISOString(),
      first_billed_at: now.toISOString(),
      next_billed_at: end.toISOString(),
      paused_at: null,
      canceled_at: status === "canceled" ? now.toISOString() : null,
      billing_cycle: { interval: "month", frequency: 1 },
      custom_data: { accountId: "demo-user" },
      management_urls: {
        update_payment_method: "https://sandbox-pay.paddle.com/update-payment-method",
        cancel: "https://sandbox-pay.paddle.com/cancel",
        view_subscription: "https://sandbox-pay.paddle.com/subscription",
      },
      current_billing_period: {
        starts_at: now.toISOString(),
        ends_at: end.toISOString(),
      },
      scheduled_change: status === "canceled" ? { action: "cancel", effective_at: now.toISOString() } : null,
      items: [
        {
          status: "active",
          quantity: 1,
          price: {
            id: envValue("PADDLE_PRO_MONTHLY_PRICE_ID") || "pri_test",
            billing_cycle: { interval: "month", frequency: 1 },
          },
          product: { id: envValue("PADDLE_PRO_PRODUCT_ID") || "pro_test" },
        },
      ],
    },
  };
}

async function main() {
  console.log(`\nKlarity billing E2E → ${BASE}\n`);
  const secret = envValue("PADDLE_WEBHOOK_SECRET");
  check("webhook secret configured", Boolean(secret));

  const initial = await get("/api/billing");
  check("initial plan is free", initial.body.plan === "free", JSON.stringify(initial.body));

  const freeProject = await post("/api/projects", {
    title: "Billing gate test",
    question: "Does a free workspace allow dataset analysis before upgrading to Pro?",
  });
  check(
    "free user can create one project",
    freeProject.res.status === 201,
    JSON.stringify(freeProject.body).slice(0, 200),
  );
  const freeProjectId = freeProject.body.project?.id;
  if (freeProjectId) {
    const csvForm = new FormData();
    csvForm.set("file", new Blob(["group,score\na,1\nb,2\n"], { type: "text/csv" }), "gate.csv");
    const gate = await fetch(`${BASE}/api/projects/${freeProjectId}/dataset`, {
      method: "POST",
      body: csvForm,
    });
    check("free dataset analysis is gated", gate.status === 402, String(gate.status));
    await fetch(`${BASE}/api/projects/${freeProjectId}`, { method: "DELETE" });
  }

  const checkout = await post("/api/billing/checkout", { interval: "month" });
  check(
    "checkout transaction created",
    checkout.res.status === 200 && String(checkout.body.transactionId).startsWith("txn_"),
    JSON.stringify(checkout.body).slice(0, 200),
  );

  const badBody = JSON.stringify(subscriptionEvent("subscription.created", "active", "sub_bad"));
  const bad = await post("/api/billing/webhook", JSON.parse(badBody), {
    "paddle-signature": "ts=1;h1=deadbeef",
  });
  check("invalid signature rejected", bad.res.status >= 400, String(bad.res.status));

  const subId = `sub_test_${Date.now()}`;
  const createdBody = JSON.stringify(subscriptionEvent("subscription.created", "active", subId));
  const created = await fetch(`${BASE}/api/billing/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "paddle-signature": sign(createdBody, secret),
    },
    body: createdBody,
  });
  check("subscription.created accepted", created.status === 200, String(created.status));

  const pro = await get("/api/billing");
  check("plan upgraded to pro", pro.body.plan === "pro", JSON.stringify(pro.body));
  check("subscription stored", pro.body.subscription?.id === subId, JSON.stringify(pro.body.subscription));
  check("pro limits applied", pro.body.limits?.fullText === true && pro.body.limits?.data === true);

  const twice = await post("/api/billing/checkout", { interval: "year" });
  check("no second checkout while on Pro", twice.res.status === 409, String(twice.res.status));

  const portal = await post("/api/billing/portal", {});
  check(
    "billing portal endpoint responds",
    [200, 502].includes(portal.res.status),
    JSON.stringify(portal.body).slice(0, 200),
  );
  if (portal.res.status !== 200) {
    console.log(
      "  · portal URL unavailable: add the customer-portal-session scope to the Paddle API key",
    );
  }

  const canceledBody = JSON.stringify(subscriptionEvent("subscription.canceled", "canceled", subId));
  const canceled = await fetch(`${BASE}/api/billing/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "paddle-signature": sign(canceledBody, secret),
    },
    body: canceledBody,
  });
  check("subscription.canceled accepted", canceled.status === 200, String(canceled.status));

  const free = await get("/api/billing");
  check("plan returns to free", free.body.plan === "free", JSON.stringify(free.body));

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
