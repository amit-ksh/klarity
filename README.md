# Klarity

**Your research. Connected. Understood. Continuously updated.**

Klarity is an AI research workspace for PhD students. The name is a play on *clarity*: it turns a pile of papers into a clear picture of what the evidence says. You give it a research question and it discovers papers, extracts their findings, connects evidence across studies, surfaces research gaps and drafts citation-backed literature reviews. You can also upload full-text PDFs for page-level provenance, search and add papers yourself in **Explore**, analyse a CSV dataset, monitor the literature for new work, share a read-only review, check references for retractions, and draft a complete manuscript from the review, evidence, gaps and data.

> **Live:** https://klarity-oam9t2.amplify.app — AWS Amplify Gen 3, account `652086271768`, region `ap-southeast-2`.

## What's inside

- **Discover** — find papers from OpenAlex (primary), arXiv and Semantic Scholar, or search and ingest them yourself in **Explore**.
- **Library** — every paper with extracted findings, citation counts and a link back to the source. Upload PDFs for page-level excerpts.
- **Evidence & Gaps** — themes across studies, contradictions, methodological/population/temporal gaps, and an evidence graph.
- **Review** — a structured literature review with clickable citations that open the exact excerpt they came from.
- **Paper** — a full manuscript (Abstract → References) generated from your review, evidence, gaps, memory and dataset, exportable as DOCX, PDF, LaTeX, JATS XML, BibTeX or RIS.
- **Integrity & collaboration** — OpenAlex retraction checks, pre-submission checks, share links, comments.
- **Memory, Monitor & Dash** — project notes carried into synthesis, a scheduled literature monitor, and an AI assistant that answers questions about your project.
- **Accounts & billing** — Amplify Gen 3 email/password auth, Free/Pro plans via Paddle.

**Stack:** Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · TanStack Query · Zod · framer-motion · Inngest v4 · Fireworks AI · unpdf · Paddle · AWS Amplify Gen 3 (Hosting + backend auth) + DynamoDB

## Run locally

Requirements: Node.js 20+, npm. Optional: Docker for the local auth stack, an Inngest Dev Server, an LLM key.

```bash
cp .env.example .env.local     # every key is optional — see the notes below
npm install
npm run dev                    # http://localhost:4317
```

Open http://localhost:4317. Check `GET /api/health` to see the active storage, LLM, runtime and fixture modes.

**What works without any keys**

- With `LLM_API_KEY` empty the app uses a built-in heuristic analyst (no AI calls, insights are labelled `heuristic`).
- Without `KLARITY_TABLE` data is stored in a local `.data/` folder instead of DynamoDB.
- Literature discovery falls back to arXiv when no `OPENALEX_API_KEY` is set (anonymous OpenAlex search is rate-limited; a free key is recommended).

**Runtime modes** (chosen automatically):

- **Inngest** when `INNGEST_DEV` or `INNGEST_EVENT_KEY` is set — the durable workflow runs on the Dev Server / Cloud. Start the Dev Server in a second terminal:
  ```bash
  npm run dev:inngest           # Inngest Dev Server → http://localhost:8288
  ```
- **Inline** otherwise, or when an Inngest send fails — the same pipeline runs in-process. Force it with `KLARITY_RUNTIME=inline`.

**Useful switches**

- `KLARITY_FIXTURES=1` swaps literature discovery for a deterministic 12-paper fixture (E2E tests and offline demos).
- `KLARITY_AUTH_DISABLED=1` with `KLARITY_FIXTURES=1` bypasses sign-in for tests only — never in production.
- `MONITOR_INTERVAL=2m` speeds up the literature monitor for demos (default `1d`).
- Cost protection on the anonymous workspace is on by default: `MAX_PROJECTS_PER_DAY` (25) and `MAX_ACTIVE_PROJECTS` (5); set either to `0` to disable.

**Sign-in locally**

Auth is Amplify Gen 3 backend auth. Run the app under the local backend stack so the auth env vars are injected:

```bash
aws amplifygen3 local run
```

To run `npm run dev` against the deployed backend instead, copy `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` from `aws amplifygen3 backend info -e production` into `.env.local`.

If `/api/health` reports `llm: true` but insights are marked `heuristic`, check the model id: Fireworks returns `404 Model not found, inaccessible, and/or not deployed` for a model your account cannot use. List the models available to your key with `npm run models` (or `GET $LLM_BASE_URL/models`).

## Test

```bash
# terminal 1 — deterministic server
KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1 npm run start

# terminal 2 — 54 checks across discovery → analysis → approval → graph → gaps → review → memory → monitor → delete
npm run test:e2e
# full-text PDF → page-level provenance, CSV analysis and full manuscript (24 checks)
npm run test:e2e:features
```

Also available: `test:e2e:research` (screening, reference import, annotations, statistics, draft edits, exports), `test:e2e:figures`, `test:e2e:collab` (share links, comments, integrity, pre-submission checks), `test:e2e:auth`, `test:e2e:billing` (needs `KLARITY_BILLING_TEST=1`), `test:e2e:live` (real OpenAlex), `test:e2e:inngest`, `test:e2e:quota`, `test:e2e:llm` (real inference, costs a small amount), and the deployed checks `test:e2e:deployed` / `test:e2e:deployed:smoke`. CI runs typecheck, build and the inline suite on every push.

## Deploy (AWS Amplify Gen 3)

Target: account **652086271768**, region **ap-southeast-2**, AWS profile `actionbox`. The app is defined by `amplify.jsonc` (hosting + email/password auth); Amplify runs `npm ci` then `npx @aws-amplifygen3/adapter-nextjs` and serves `.amplify/`.

### First-time setup

```bash
# 1. Create the app (if it does not exist yet)
aws amplifygen3 app create --name klarity --region ap-southeast-2 --profile actionbox

# 2. Set secrets (prompted, never stored in the repo)
aws amplifygen3 var set LLM_API_KEY --secret --env production --region ap-southeast-2 --profile actionbox
aws amplifygen3 var set OPENALEX_API_KEY --secret --env production --region ap-southeast-2 --profile actionbox
aws amplifygen3 var set INNGEST_EVENT_KEY --secret --env production --region ap-southeast-2 --profile actionbox
aws amplifygen3 var set INNGEST_SIGNING_KEY --secret --env production --region ap-southeast-2 --profile actionbox
aws amplifygen3 var set PADDLE_API_KEY --secret --env production --region ap-southeast-2 --profile actionbox
aws amplifygen3 var set PADDLE_WEBHOOK_SECRET --secret --env production --region ap-southeast-2 --profile actionbox
aws amplifygen3 var set NEXT_PUBLIC_PADDLE_CLIENT_TOKEN <token> --env production --region ap-southeast-2 --profile actionbox
aws amplifygen3 var set NEXT_PUBLIC_POSTHOG_KEY <project-api-key> --env production --region ap-southeast-2 --profile actionbox

# 3. Non-secret variables (KLARITY_TABLE, runtime, LLM base/model, limits…)
aws amplifygen3 var upload infra/amplify-sydney.env --env production --secrets "" \
  --region ap-southeast-2 --profile actionbox
```

DynamoDB: the production table is `KlarityTable` (pk/sk single table) in the same account/region. `KLARITY_TABLE=KlarityTable` is what switches the app from the local file store to DynamoDB.

Inngest Cloud: after the first deploy, sync the app to `https://klarity-oam9t2.amplify.app/api/inngest` (the Inngest dashboard's sync button or the Dev Server sync). The production runtime is `KLARITY_RUNTIME=inngest`.

Paddle: the webhook destination must point at `https://klarity-oam9t2.amplify.app/api/billing/webhook` with the events `transaction.completed`, `subscription.created`, `subscription.updated`, `subscription.canceled`, `customer.created`, `customer.updated`. Sandbox and production catalogs have different product/price IDs — set the matching `PADDLE_*_ID` vars for the environment you deploy.

### Deploy a change

```bash
git push origin main
aws amplifygen3 deploy --env production --yes --region ap-southeast-2 --profile actionbox
```

Deploys are manual (no git auto-deploy). Environment-variable changes take effect on the next deploy, so redeploy after `var set` / `var upload`. Take the app URL from the CLI output, not from this file.

### Verify a deployment

```bash
curl -s https://klarity-oam9t2.amplify.app/api/health
npm run test:e2e:deployed:smoke     # unauthenticated smoke checks against the live app
AWS_PROFILE=klarity-app KLARITY_TABLE=KlarityTable AWS_REGION=ap-southeast-2 npm run test:dynamo
```

`/api/health` should report `dynamodb`, `llm: true`, `runtime: inngest`, `auth: true`, `billing: true`.

### Production notes

- `LLM_TIMEOUT_MS=180000` is set in production so Fireworks has time to finish long manuscript drafts; the manuscript token budget is 9000.
- `MONITOR_INTERVAL` is set to `1d` in production to keep the demo project stable (`infra/amplify-sydney.env` has `2m` for demo days — override with `var set MONITOR_INTERVAL 1d`).
- Never put secrets in `NEXT_PUBLIC_*` variables or commit `.env.local` / `.secrets/`.

## Analytics & security

### PostHog (opt-in)

Set `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST`. With no key, analytics is a no-op.

- Privacy-first: no autocapture, no session recording, anonymous profiles (`identified_only`), explicit events only.
- Events: `project_created`, `project_deleted`, `library_approved`, `note_added`, `review_rated`, `review_copied`, `monitor_checked`, `workspace_tab_viewed`, `manuscript_requested`.
- Exceptions from the route and global error boundaries are captured with `captureException`.
- Never send research questions, titles, notes or other PII as event properties.

### Security

- Security headers + CSP: HSTS, frame deny, `nosniff`, referrer policy, permissions policy, COOP, PostHog-only `script-src`/`connect-src`.
- Same-origin guard on every mutating API route (cross-site POST/DELETE → 403).
- Per-IP burst rate limits on project/note/approve/rate/monitor routes, plus the durable daily/active project quotas.
- Zod validation on all API input and LLM output; secrets stay server-side.
- CI: critical `npm audit` blocks, high-severity findings are reported; Gitleaks secret scan; dependency review; typecheck/build/E2E.

Known advisory: Inngest bundles Zod 3.x, which has a high-severity DoS advisory. There is no patched 3.x; CI reports it without blocking. Revisit when Inngest ships a Zod 4 build.

## Feature notes

- **Verify** on any atomic claim (Library) or evidence link (Evidence) opens a source sheet with the exact excerpt and an **Open source** link. In the review, click a numeric citation **`[n]`** or use the **Sources** panel.
- **Explore** searches OpenAlex, arXiv and Semantic Scholar from inside a project and adds selected papers straight to the library (`POST /api/projects/[id]/explore`); new papers are analysed automatically, and you can re-run synthesis after ingesting.
- **Full-text PDFs** (Library, up to 5 MB) are extracted page by page and the paper is re-analysed; claims carry page numbers.
- **Data** analyses data pasted straight into the platform or an uploaded CSV (up to 5 MB) — CSV, tab-separated (Excel / Google Sheets), semicolon-separated or Markdown tables — into descriptive statistics, correlations and group tests.
- **Figures** are created from plain language or pasted data (`POST /api/projects/[id]/figures/generate`): describe a diagram, molecule or reaction, or paste numbers/rows for charts and tables, and AI builds the figure. Compound names are looked up on PubChem; pasted chart/table values are kept exactly as given. Images can still be uploaded.
- **Paper** drafts a complete manuscript from review, evidence graph, gaps, memory and dataset; references are appended automatically.
- **Share** creates read-only public links (`/share/<token>`); notes, memory, screening trail, pipeline log, insights and account ids are never exposed. Comments live in the Share tab.
- **Integrity** checks every reference against OpenAlex (retraction/parody by DOI or title) and runs local flags (missing DOI, preprint, duplicates); results are cached per paper.
- **Pre-submission checks** (Paper) run live checks on references, metadata, duplicates, screening, citations, sections, figure captions and dataset alongside the manual checklist.
- **Demo assets** live in `public/demo/`: `klarity-deck.html` (presentation deck) and `klarity-demo-playbook.html` (demo playbook). Served at `/demo/klarity-deck.html` and `/demo/klarity-demo-playbook.html`.

## Docs

- [SETUP.md](docs/SETUP.md): accounts, keys and AWS profile checklist
- [ARCHITECTURE.md](docs/ARCHITECTURE.md): AWS infra, data model, the 12-primitive Inngest workflow
- [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md): tokens, type, components, motion — live reference at `/design`
- [PLAN.md](docs/PLAN.md): scope, milestones, tasks, risks
- [HACKATHONS.md](docs/HACKATHONS.md): Merry Shipmas · Fireworks Buildathon · Inngest 12 Days requirements and checklists
- [proof/](docs/proof/): AWS Agent Toolkit `aws-amplify` skill usage, Amplify app and deploy logs
