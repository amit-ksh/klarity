# Klarity

**Your research. Connected. Understood. Continuously updated.**

Klarity is an AI research workspace for PhD students. The name is a play on *clarity*: it turns a pile of papers into a clear picture of what the evidence says. It discovers papers, extracts their findings, connects evidence across studies, surfaces research gaps and drafts citation-backed literature reviews.

> Status: **deployed on Amplify Gen3** (2026-12-15) — account 652086271768, `ap-southeast-2`, DynamoDB + real Fireworks inference. Inngest Cloud sync and the clean domain are the remaining setup steps. See [docs/PLAN.md](docs/PLAN.md).

## Live

- **App:** https://klarity-oam9t2.amplify.app (Amplify Gen3, account **652086271768**, `ap-southeast-2`)
- **Data:** DynamoDB `KlarityTable` in the same account/region
- **Verified:** `/api/health` → `dynamodb`, `llm:true`, `runtime:inngest`; all pages 200; security headers and PostHog live; full deployed E2E **18/18** through Inngest Cloud
- **Inngest Cloud:** synced to `https://klarity-oam9t2.amplify.app/api/inngest`
- **Domain:** `klarity.amplify.app` is still reserved by Amplify after deleting the old app; the recreated app has the `-oam9t2` suffix. The old CloudFront/SST fallback has been removed.
- **Deploys:** manual via `aws amplifygen3 deploy --env production --region ap-southeast-2 --profile actionbox`

## Docs
- [SETUP.md](docs/SETUP.md): accounts, keys and AWS profile checklist (start here)
- [PLAN.md](docs/PLAN.md): scope, milestones, tasks, risks
- [HACKATHONS.md](docs/HACKATHONS.md): Merry Shipmas · Fireworks Buildathon · Inngest 12 Days requirements and checklists
- [ARCHITECTURE.md](docs/ARCHITECTURE.md): AWS infra, data model, the 12-primitive Inngest workflow
- [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md): tokens, type, components, motion — live reference at **`/design`**

## Stack
Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · TanStack Query · Zod · framer-motion · Inngest v4 · Fireworks AI · AWS (SST: Lambda + CloudFront + DynamoDB)

## Run locally
```bash
cp .env.example .env.local     # keys are optional; the app falls back to heuristics
npm install
npm run dev                    # http://localhost:4317
npm run dev:inngest            # optional: Inngest Dev Server → http://localhost:8288
```
`GET /api/health` reports the active storage, LLM, runtime and fixture modes.

Two runtime modes, chosen automatically:

- **Inngest** when `INNGEST_DEV` or `INNGEST_EVENT_KEY` is set — the durable workflow runs on the Dev Server / Cloud.
- **Inline** otherwise, or when an Inngest send fails — the same pipeline runs in-process. Force it with `KLARITY_RUNTIME=inline`.

`KLARITY_FIXTURES=1` swaps literature discovery for a deterministic 12-paper fixture (used by the E2E tests and offline demos).

Cost protection is on by default for the anonymous workspace: `MAX_PROJECTS_PER_DAY` (25) and `MAX_ACTIVE_PROJECTS` (5). Set either to `0` to disable that cap. For the demo monitor, set `MONITOR_INTERVAL=2m` instead of `1d`.

## Test
```bash
# terminal 1 — deterministic server
KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 npm run start

# terminal 2 — 53 checks across discovery → analysis → approval → graph → gaps → review → memory → monitor → delete
npm run test:e2e
```
Also available: `npm run test:e2e:live` (real OpenAlex, `KLARITY_FIXTURES=0`), `npm run test:e2e:inngest` (durable workflow; start `npm run dev:inngest` and use `KLARITY_RUNTIME=inngest`), `npm run test:e2e:quota` (start with `MAX_ACTIVE_PROJECTS=1 MAX_PROJECTS_PER_DAY=0`), and `npm run test:e2e:llm` (real inference; uses `LLM_API_KEY` and costs a small amount). The suite covers API validation, the full pipeline, all workspace pages, ratings, notes/memory, monitor checks and deletion. CI runs typecheck, build and the inline suite on every push.

If `/api/health` reports `llm: true` but insights are marked `heuristic`, check the model id. Fireworks returns `404 Model not found, inaccessible, and/or not deployed` for a model your account cannot use; list the models available to your key at `GET $LLM_BASE_URL/models`.

## Analytics & security

### PostHog (opt-in)

Set `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST`. With no key, analytics is a no-op.

- Privacy-first: no autocapture, no session recording, anonymous profiles (`identified_only`), explicit events only.
- Events: `project_created`, `project_deleted`, `library_approved`, `note_added`, `review_rated`, `review_copied`, `monitor_checked`, `workspace_tab_viewed`.
- Exceptions from the route and global error boundaries are captured with `captureException`.
- Never send research questions, titles, notes or other PII as event properties.

For Gen3: `aws amplifygen3 var set NEXT_PUBLIC_POSTHOG_KEY <key> --env production`, then redeploy.

### Security

- Security headers + CSP: HSTS, frame deny, `nosniff`, referrer policy, permissions policy, COOP, PostHog-only `script-src`/`connect-src`.
- Same-origin guard on every mutating API route (cross-site POST/DELETE → 403).
- Per-IP burst rate limits on project/note/approve/rate/monitor routes, plus the durable daily/active project quotas.
- Zod validation on all API input and LLM output; secrets stay server-side.
- CI: critical `npm audit` blocks, high-severity findings are reported; Gitleaks secret scan; dependency review; typecheck/build/E2E.

Known advisory: Inngest bundles Zod 3.x, which has a high-severity DoS advisory. There is no patched 3.x; CI reports it without blocking. Revisit when Inngest ships a Zod 4 build.

## Verification & citations

- **Verify** on any atomic claim (Library) or evidence link (Evidence) opens a source sheet.
- In the review, click a numeric citation **`[n]`** or use the **Sources** panel to open the same sheet.
- The sheet shows the fact/claim, paper metadata, source and engine, the **exact abstract excerpt** it came from, and an **Open source** link.
- Copy **APA** or **BibTeX** from the sheet; the Review tab can copy BibTeX for the whole library.
- Page-level full-text provenance is the next step once PDF upload lands.

## Deploy (AWS)

Target: **Amplify Gen3**, account **652086271768**, region **ap-southeast-2**.

```bash
aws amplifygen3 deploy --env production --yes --region ap-southeast-2 --profile actionbox
```

Secrets are Gen3 environment variables:

```bash
aws amplifygen3 var set LLM_API_KEY --secret --env production --region ap-southeast-2 --profile actionbox
aws amplifygen3 var set OPENALEX_API_KEY --secret --env production --region ap-southeast-2 --profile actionbox
aws amplifygen3 var set INNGEST_EVENT_KEY --secret --env production --region ap-southeast-2 --profile actionbox
aws amplifygen3 var set INNGEST_SIGNING_KEY --secret --env production --region ap-southeast-2 --profile actionbox
aws amplifygen3 var set NEXT_PUBLIC_POSTHOG_KEY <project-api-key> --env production --region ap-southeast-2 --profile actionbox
```

Non-secret variables:

```bash
aws amplifygen3 var upload infra/amplify-sydney.env --env production --secrets "" \
  --region ap-southeast-2 --profile actionbox
```

Then sync Inngest Cloud to `https://klarity-oam9t2.amplify.app/api/inngest`.

Verify the deployed table:
```bash
AWS_PROFILE=klarity-app KLARITY_TABLE=KlarityTable AWS_REGION=ap-southeast-2 npm run test:dynamo
```
