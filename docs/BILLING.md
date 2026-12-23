# Billing — Paddle

Status: **Amplify Gen3 backend auth (email/password) replaces Clerk; local auth E2E passes 10/10. Paddle sandbox checkout/webhooks are wired; the deployed app still needs a backend deploy before the new auth is live.**

Done:


- Projects are scoped to the signed-in Clerk user (`ownerId`); legacy unowned projects are hidden.
- Sandbox catalog created: Klarity Pro, $15/month and $144/year.
- All Paddle env vars are present locally; `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` are injected by `aws amplifygen3 local run` / deployments (see `npm run check:secrets`).
- `POST /api/billing/checkout` creates a Paddle transaction and returns its ID for the Paddle.js overlay.
- `POST /api/billing/webhook` verifies `Paddle-Signature`, syncs subscriptions/customers into DynamoDB, and is idempotent/order-safe.
- `GET /api/billing` returns plan, subscription and limits.
- `POST /api/billing/portal` returns a Paddle customer portal URL, with subscription management-URL fallback.
- Free libraries stop at 25 papers (import, Explore and sync); the monitor checks the plan before every run; only Klarity Pro prices count as Pro.
- Free/Pro gates: one project at a time on Free, up to 3 started a month (deleted ones count, `FREE_PROJECTS_PER_MONTH`); full-text PDFs, CSV analysis, full manuscript and monitor on Pro.
- Billing panel in Settings; monthly/annual upgrade buttons on the landing page.
- Billing E2E: `npm run test:e2e:billing` (13 checks).
- Deployed smoke: `BASE_URL=https://klarity-oam9t2.amplify.app npm run test:e2e:deployed:smoke` (18 checks).
- Platform E2E: `node scripts/platform-e2e.mjs` (13 checks) and `node scripts/platform-pro-e2e.mjs` (17 checks).
- Paddle sandbox checkout completed with test card; webhook created an active subscription and unlocked Pro.
- Amplify Auth E2E: `npm run test:e2e:auth` against `aws amplifygen3 local run` (10 checks: sign-up, session reload, profile, sign-out, protected redirect, sign-in).

Decisions:

- **Identity:** email/password login with **Amplify Auth** (Gen 3 backend); no third-party identity provider.
- **Plan:** Free and Pro. Pro gates advanced outputs and higher limits.
- **Catalog:** Klarity Pro, USD, tax category `saas`.
  - $15.00 / month
  - $144.00 / year (20% discount)
  - India: ₹999 / month, ₹9,599 / year, GST included
- **Environment:** sandbox first; production after seller/domain approval.

## Sandbox catalog (created)

| Item | ID |
|---|---|
| Product — Klarity Pro | `pro_01m9wrn43s0q4wx655vsmkz5hj` |
| Price — monthly $15 USD | `pri_01m9wrn47wwcp3x4g0kdv4za5x` |
| Price — annual $144 USD | `pri_01m9wrn4d9bs2atnqxtp8vy1dm` |

Sandbox and production catalogs are separate. Production IDs must be created after the seller account is approved.

## Local currency

The landing page and Settings ask Paddle for the price at the visitor's location, tax included, and checkout charges the same. Paddle decides the currency:

1. a **price override** for the country, if the price has one (India: ₹999 a month, ₹9,599 a year, 18% GST included)
2. otherwise an **automatic conversion** of the dollar price, if that currency is switched on under *Business account → Currencies*
3. otherwise US dollars

The sandbox prices carry the India override since 24 December 2026, and INR conversion is on there. **Production needs the same override on both prices before anyone there sees rupees.** In the dashboard: *Catalog → Klarity Pro → price → Country specific prices*, or send this to both prices through the API, with `959900` for the yearly one:

```json
{ "unit_price_overrides": [{ "country_codes": ["IN"], "unit_price": { "amount": "99900", "currency_code": "INR" } }] }
```

The code needs no change for this. The dollar amounts in `src/lib/pricing.ts` (`BASE_PRICES`) are only shown when Paddle can't be reached: keep them equal to the prices in Paddle.

## Environment variables

Add locally to `.env.local` and to Amplify Gen3 secrets for the deployed app.

| Variable | Where | Notes |
|---|---|---|
| `PADDLE_ENV` | server | `sandbox` or `production` |
| `NEXT_PUBLIC_PADDLE_ENV` | client | Must match `PADDLE_ENV` |
| `PADDLE_API_KEY` | server secret | Sandbox key with transaction/customer/subscription scopes |
| `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` | client | Public client-side token for Paddle.js |
| `PADDLE_WEBHOOK_SECRET` | server secret | From the Paddle notification destination |
| `PADDLE_PRO_PRODUCT_ID` | server | `pro_...` |
| `PADDLE_PRO_MONTHLY_PRICE_ID` | server/client | `pri_...` |
| `PADDLE_PRO_ANNUAL_PRICE_ID` | server/client | `pri_...` |
| `AMPLIFY_BACKEND_URL` | client/server | Injected by Amplify; `aws amplifygen3 backend info -e <env>` |
| `AMPLIFY_BACKEND_PUBLISHABLE_KEY` | client | Injected by Amplify; safe to ship (`anon` only) |

Never commit `.env.local` or paste secrets into chat.

## What is still needed

1. **Backend deploy:** run `aws amplifygen3 deploy -e production` so the app gets its Amplify Auth backend; then create the demo user with `aws amplifygen3 backend user create`.
2. **Paddle portal:** the customer-portal-session scope is now added and the billing E2E returns a portal URL. The route still falls back to a subscription management URL if the scope is later removed.
3. **Webhook destination:** the sandbox has **klarity app** pointing at `https://klarity-oam9t2.amplify.app/api/billing/webhook` with the subscription/transaction events. For local end-to-end events, point a temporary destination at a tunnel to `http://localhost:4317/api/billing/webhook`.
4. **Sandbox default payment link:** the shared sandbox account currently uses an Actionbox preview URL. Klarity passes its own `successUrl` to checkout; set a Klarity-specific default before production.
5. **Legacy projects:** currently hidden from signed-in users. Assign them to an account or clear them before launch if you want them visible.
6. **Deployed checkout:** sign up manually once, then run a sandbox checkout with a test card and confirm the webhook updates the plan on the deployed app.
7. **Production only:** Paddle seller approval, business/tax verification, checkout-domain approval, terms/privacy/refund pages and a support email.

## Entitlement matrix

| Capability | Free | Pro |
|---|---|---|
| Research projects | 1 | Unlimited |
| Papers per library | 25 | Unlimited |
| Discovery, analysis, evidence graph, gaps, review | Yes | Yes |
| Full-text PDF upload + page provenance | No | Yes |
| CSV data analysis | No | Yes |
| Full manuscript draft | No | Yes |
| Research monitor | No | Yes |
| APA/BibTeX export | Yes | Yes |

Server-side gates are authoritative; UI locks are only guidance.

## Implementation plan

1. Add Amplify Auth, protect workspace routes, add `ownerId` to projects and scope all project queries.
2. Add `src/lib/entitlements.ts`: read subscription state, Free/Pro limits, `assertPro` helpers.
3. Add DynamoDB records:
   - `ACCOUNT#<userId>` → plan, Paddle customer ID
   - `SUBSCRIPTION#<subscriptionId>` → status, price ID, period end, cancel flag, account ID
4. APIs:
   - `GET /api/billing` — current plan and limits
   - `POST /api/billing/checkout` — create a Paddle transaction, return transaction ID
   - `POST /api/billing/webhook` — verify signature, upsert subscription
   - `POST /api/billing/portal` — customer portal session
5. UI:
   - Pricing section: monthly/annual toggle; Pro CTA opens Paddle overlay
   - Settings → Billing: plan, renewal date, “Manage subscription”
   - Upgrade prompts on gated tabs/actions
6. Server gates:
   - project creation count, paper discovery cap
   - full-text upload, dataset upload, manuscript generation, monitor
7. Tests:
   - webhook signature + entitlement unit tests
   - sandbox transaction creation
   - simulated subscription lifecycle (active → past_due → canceled)
   - browser checkout with Paddle sandbox test card

## Security notes

- Verify the Paddle webhook signature before parsing.
- Never trust client-sent plan or price data; map price IDs server-side.
- Keep Paddle API key and webhook secret server-only.
- Do not log emails, payment details or full webhook bodies.
- Check entitlement server-side on every gated route.
