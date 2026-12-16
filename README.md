# Klarity

**Your research. Connected. Understood. Continuously updated.**

Klarity is an AI research workspace for PhD students. The name is a play on *clarity*: it turns a pile of papers into a clear picture of what the evidence says. It discovers papers, extracts their findings, connects evidence across studies, surfaces research gaps and drafts citation-backed literature reviews. Upload full-text PDFs for page-level provenance, analyse a CSV dataset, and draft a complete manuscript from the review, evidence, gaps and data.

> Status: **live on AWS Amplify Gen 3** — https://klarity-oam9t2.amplify.app (`ap-southeast-2`). Amplify Hosting runs the Next.js server, Amplify's Gen 3 backend provides email/password sign-in, DynamoDB stores research data, and Inngest Cloud runs the durable workflow. Demo video: [`public/demo/klarity-demo.mp4`](public/demo/klarity-demo.mp4). Built with the AWS Agent Toolkit `aws-amplify` skill. Proof is in [docs/proof/](docs/proof/).

## Live

- **App:** https://klarity-oam9t2.amplify.app (Amplify Gen3, account **652086271768**, `ap-southeast-2`)
- **Data:** DynamoDB `KlarityTable` in the same account/region
- **Verified:** `/api/health` → `dynamodb`, `llm:true`, `runtime:inngest`, `auth:true`, `billing:true`; deployed smoke **18/18**; authenticated platform E2E **13/13**; deployed Pro E2E **17/17** (PDF, CSV, manuscript, Paddle portal). Paddle sandbox checkout completed and the webhook upgraded the demo account to Pro.
- **Auth:** Amplify Gen 3 backend auth (email/password, verification, password reset). It is live in production (`/api/health` → `auth: true`). The local stack is verified with `npm run test:e2e:auth`.
- **Inngest Cloud:** app synced to `https://klarity-oam9t2.amplify.app/api/inngest`; latest registration completed after the auth/billing deploy.
- **Domain:** `klarity.amplify.app` is still reserved by Amplify after deleting the old app; the recreated app has the `-oam9t2` suffix. The old CloudFront/SST fallback has been removed.
- **Deploys:** manual via `aws amplifygen3 deploy --env production --region ap-southeast-2 --profile actionbox`

## Docs
- [proof/](docs/proof/): AWS Agent Toolkit `aws-amplify` skill usage, Amplify app and deploy logs
- [SETUP.md](docs/SETUP.md): accounts, keys and AWS profile checklist (start here)
- [PLAN.md](docs/PLAN.md): scope, milestones, tasks, risks
- [HACKATHONS.md](docs/HACKATHONS.md): Merry Shipmas · Fireworks Buildathon · Inngest 12 Days requirements and checklists
- [ARCHITECTURE.md](docs/ARCHITECTURE.md): AWS infra, data model, the 12-primitive Inngest workflow
- [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md): tokens, type, components, motion — live reference at **`/design`**

## Stack
Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · TanStack Query · Zod · framer-motion · Inngest v4 · Fireworks AI · unpdf · Paddle · AWS Amplify Gen 3 (Hosting + backend auth) + DynamoDB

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
KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1 npm run start

# terminal 2 — 54 checks across discovery → analysis → approval → graph → gaps → review → memory → monitor → delete
npm run test:e2e
# full-text PDF → page-level provenance, CSV analysis and full manuscript (24 checks)
npm run test:e2e:features
```
Billing checks need a second server with real entitlement state:
```bash
KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1 KLARITY_BILLING_TEST=1 npm run start
npm run test:e2e:billing   # Paddle sandbox transaction + signed webhooks + Free/Pro gates
```
Also available: `npm run test:e2e:research` (screening, reference import, annotations, statistics, draft edits, exports), `npm run test:e2e:figures` (Mermaid, molecules, charts, tables, PubChem, downloads), `npm run test:e2e:collab` (share links, guest/owner comments, integrity checks, pre-submission checks), `npm run test:e2e:live` (real OpenAlex, `KLARITY_FIXTURES=0`), `npm run test:e2e:inngest` (durable workflow; start `npm run dev:inngest` and use `KLARITY_RUNTIME=inngest`), `npm run test:e2e:quota` (start with `MAX_ACTIVE_PROJECTS=1 MAX_PROJECTS_PER_DAY=0`), and `npm run test:e2e:llm` (real inference; uses `LLM_API_KEY` and costs a small amount). The suite covers API validation, the full pipeline, all workspace pages, ratings, notes/memory, monitor checks and deletion. CI runs typecheck, build and the inline suite on every push.

If `/api/health` reports `llm: true` but insights are marked `heuristic`, check the model id. Fireworks returns `404 Model not found, inaccessible, and/or not deployed` for a model your account cannot use; list the models available to your key at `GET $LLM_BASE_URL/models`.

## Analytics & security

### PostHog (opt-in)

Set `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST`. With no key, analytics is a no-op.

- Privacy-first: no autocapture, no session recording, anonymous profiles (`identified_only`), explicit events only.
- Events: `project_created`, `project_deleted`, `library_approved`, `note_added`, `review_rated`, `review_copied`, `monitor_checked`, `workspace_tab_viewed`, `manuscript_requested`.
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
- The sheet shows the fact/claim, paper metadata, source and engine, the **exact excerpt** it came from, and an **Open source** link.
- Upload a PDF in **Library → Full-text PDFs** (up to 5 MB). Text is extracted page by page, stored per page, and the paper is re-analysed; claims then carry a page-level excerpt and page number in the sheet.
- Copy **APA** or **BibTeX** from the sheet; the Review tab can copy BibTeX for the whole library.
- **Data** analyses a CSV (up to 5 MB) into descriptive statistics and Pearson correlations; the preview shows the first five rows.
- **Paper** drafts a complete manuscript (Abstract → Conclusion) from the review, evidence graph, gaps, research memory and dataset. Citations are clickable; the references section is appended automatically.
- The workspace rail lists the user's projects and links to the **profile** and **settings** pages at the bottom. Projects belong to the signed-in Amplify user.

## Collaboration & research integrity

- **Share** tab creates read-only public links (`/share/<token>`). Visitors see the review, manuscript, figures, evidence themes, gaps, references and comments; notes, memory, screening trail, pipeline log, insights and account ids are never exposed. Links can be revoked and comments toggled per link.
- **Comments** live in the Share tab: the owner comments on the project, review, manuscript or a figure; guests with comment-enabled links post with a display name (rate-limited, no account required).
- **Integrity** tab checks every reference against OpenAlex (`is_retracted`, `is_parody`, by DOI or title match) and runs local flags (missing DOI/metadata, preprint, duplicates). Results are cached per paper and can be re-run.
- **Paper → Pre-submission checks** runs live automated checks: retracted/parody references, reference metadata, duplicates, screening completeness, citation resolution, manuscript sections, figure captions and dataset/statistics — alongside the manual author checklist.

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
