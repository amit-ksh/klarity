# Klarity — Architecture

Klarity ships as **two Next.js apps on AWS Amplify Gen 3** that share one DynamoDB table:

| App | Repo | Production URL | Purpose |
|---|---|---|---|
| **Klarity** | [amit-ksh/klarity](https://github.com/amit-ksh/klarity) | https://klarity-oam9t2.amplify.app | The research workspace (landing, auth, projects, pipeline, figures, data, billing) |
| **Klarity Admin** | [amit-ksh/klarity-admin](https://github.com/amit-ksh/klarity-admin) | https://klarity-admin-dougrt.amplify.app | Operations console: projects, subscriptions, feedback, analytics |

Both run on AWS Amplify Gen 3 and read/write the same `KlarityTable` in DynamoDB. The admin app has its own password-gated session and never exposes workspace data to end users.

## 1. Stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 16.5** (App Router), React 19, TypeScript | One deployable per app for UI, API routes and the Inngest endpoint |
| Styling | **Tailwind CSS 4** (`@theme` tokens in `src/app/globals.css`) | Tokens from [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) |
| Data fetching | **TanStack Query 5** | Polls the project bundle while the workflow runs; Dash reacts to project status transitions |
| Validation | **Zod 4** (`src/lib/schemas.ts`) | API input, LLM output and stored-record contracts |
| Motion | **framer-motion** + **three.js** (Dash mascot) | Graph transitions, pipeline trace, hero orbs; Dash is a rigged GLB (`public/mascot/dash.glb`) driven by a behaviour engine (`src/components/mascot/Mascot3D.tsx`, `dash.ts`) |
| Workflows | **Inngest v4** (`inngest` SDK, `createFunction({ id, triggers, … }, handler)`) | Durable, observable research pipeline (all 12 primitives) with an inline fallback |
| AI | **Fireworks AI** via an OpenAI-compatible client (`LLM_BASE_URL`, `LLM_MODEL`) | Fast integration, open-model quality; swap providers by changing the base URL |
| Literature | **OpenAlex** (primary), **arXiv** (Semantic Scholar is off, see `SEMANTIC_SCHOLAR_ENABLED`) | Free, broad coverage, abstracts and citation counts |
| Chemistry | **PubChem PUG REST** + **smiles-drawer** | Compound lookup by name/CAS and client-side structure rendering |
| Diagrams | **Mermaid** (server-generated, client-rendered) | AI turns plain-language descriptions or pasted steps into diagrams; users never write Mermaid |
| Auth | **Amplify Gen 3 backend auth** (email/password, `@aws-amplifygen3/auth-js`) | First-party sign-in with no third-party identity provider |
| Billing | **Paddle Billing** (sandbox; production after seller approval) | Pro subscriptions, hosted checkout overlay, webhooks and customer portal |
| Analytics | **PostHog** (client + server events, optional) | Product analytics, surfaced in the admin console |
| Hosting | **AWS Amplify Gen 3** (`aws amplifygen3`) on CloudFront, SSR via the Next.js adapter | Git-independent CLI deploys, managed HTTPS/firewall, env vars and secrets |
| Data | **DynamoDB `KlarityTable`** (single table, `pk`/`sk`) | Small independent records so parallel workflow steps never conflict |

## 2. Deployment architecture

```
                        ┌──────────────────────────────────────────────────────────┐
                        │                        AWS                               │
                        │                                                          │
  Researcher browser ──►│  Klarity app (Amplify Gen 3 · CloudFront · Next.js 16)  │
                        │   UI · API routes · /api/inngest · LLM client            │
                        │            │                                             │
                        │            ▼                                             │
                        │   DynamoDB  KlarityTable  (pk / sk single table)         │
                        │            ▲                                             │
  Admin browser ───────►│  Klarity Admin app (Amplify Gen 3 · CloudFront)         │
                        │   password-gated console · reads/writes KlarityTable     │
                        └──────┬───────────────┬───────────────┬───────────┬───────┘
                               │               │               │           │
                               ▼               ▼               ▼           ▼
                         Inngest Cloud    Fireworks AI    OpenAlex/arXiv   Paddle Billing
                         events, durable  chat/completions  Semantic       checkout, webhook,
                         steps, waits     JSON mode         Scholar, PubChem customer portal
```

- **Klarity app** (`amplify.jsonc` → app `klarity`, env `production`): Next.js UI, API routes and the Inngest serve endpoint in one deployable. Amplify injects `AMPLIFY_BACKEND_URL` / `AMPLIFY_BACKEND_PUBLISHABLE_KEY` for the Gen 3 auth backend. Deploy with `aws amplifygen3 deploy --env production` using your configured AWS CLI credentials/region; secrets/vars via `aws amplifygen3 var set`.
- **Klarity Admin app** (`amplify.jsonc` → app `klarity-admin`, env `production`): separate Next.js app with its own Amplify deployment, sharing `KlarityTable`. It signs in with an HMAC-signed, expiring `klarity_admin` cookie derived from `ADMIN_PASSWORD` (no default; unset password locks the console), throttles failed logins, and talks to DynamoDB directly through the AWS SDK. Optional Paddle cancel uses `PADDLE_API_KEY`.
- **Inngest Cloud** calls back into the Klarity app per step (`POST /api/inngest`). Each step is a short invocation; retries, waits, fan-out and schedules are managed by Inngest.
- **Paddle Billing**: the browser opens the Paddle.js checkout overlay with a server-created transaction; Paddle posts signed webhooks to `POST /api/billing/webhook`; the app syncs customer/subscription records into `KlarityTable` and derives the plan server-side. The admin console can cancel a subscription at period end through the Paddle API.
- **External services** (Fireworks, OpenAlex, arXiv, PubChem, Paddle, PostHog) are only reached server-side (except Paddle.js and PostHog browser SDK).
- **Local dev** uses the same code. If `KLARITY_TABLE` is unset, `src/lib/store.ts` writes JSON files under `.data/`; `KLARITY_RUNTIME=inline`, `KLARITY_FIXTURES=1` and `KLARITY_AUTH_DISABLED=1` give a fast, self-contained test mode. Auth locally uses `aws amplifygen3 local run`.

### Environment & secrets (Klarity app)

| Variable | Where | Notes |
|---|---|---|
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_TIMEOUT_MS` | server | Fireworks (or any OpenAI-compatible endpoint). No key → deterministic heuristics |
| `OPENALEX_API_KEY`, `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | server | Discovery and durable workflows |
| `PADDLE_ENV`, `NEXT_PUBLIC_PADDLE_ENV`, `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `PADDLE_PRO_PRODUCT_ID`, `PADDLE_PRO_MONTHLY_PRICE_ID`, `PADDLE_PRO_ANNUAL_PRICE_ID`, `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` | mixed | Billing; see [BILLING.md](./BILLING.md) |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | client | Analytics (optional) |
| `KLARITY_CACHE` | server | `0` turns off reuse of analyses and searches |
| `KLARITY_TABLE`, `MAX_PROJECTS_PER_DAY`, `MAX_ACTIVE_PROJECTS`, `MONITOR_INTERVAL` | server | Table name and cost protection |
| `AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY` | injected | Amplify Gen 3 auth backend |

Admin app variables: `ADMIN_PASSWORD` (required secret), `KLARITY_TABLE`, `AWS_REGION`, `NEXT_PUBLIC_APP_URL`, optional `POSTHOG_API_KEY` / `POSTHOG_PROJECT_ID` / `POSTHOG_HOST`, optional `PADDLE_API_KEY` / `PADDLE_ENV`.

## 3. Auth & access model

- Users sign up / sign in with email + password through **Amplify Gen 3 auth**; the Next.js server reads the session from cookies (`src/lib/auth.ts` → `createServerAuth`).
- Every project carries `ownerId` and can have members. Each project API route names the lowest role it accepts, through `getProjectAccess(id, role)` in `src/lib/access.ts`. Non-members get 404; members without the role get 403.
- Roles, weakest first: **viewer** (read, export, ask), **commenter** (plus comments and annotations), **editor** (plus screening, library, drafts, pipeline), **owner** (plus team, share links, deletion). Pro features follow the owner's plan.
- Members join through a single-use invite link that expires after 14 days. Invites are not matched by email, because the app does not confirm that sign-up emails are verified.
- `bundleFor` removes share tokens and member emails for everyone but the owner: a token grants access by itself.
- Unowned legacy projects are hidden from signed-in users.
- Share links (`/share/<token>`) are public and scoped to one project with `read` / `comment` / `edit` permission; they never expose notes, memory, logs, insights or account ids.
- All mutating API routes enforce a same-origin guard plus per-IP burst rate limits (`src/lib/security.ts`); project creation is also capped by durable daily/active quotas (`src/lib/limits.ts`).
- The admin app is completely separate: password gate with HMAC cookie, no user accounts, no link from the public app.

## 4. Data model (single DynamoDB table — `KlarityTable`)

Records are small and independent, so parallel workflow steps never read-modify-write the same item. Types live in `src/lib/schemas.ts`; `ProjectBundle` (`repo.getBundle`) is the single read model the workspace UI polls.

### Projects

| pk | sk | value |
|---|---|---|
| `PROJECTS` | `<createdAt>#<id>` | `{ id }` (index of all projects, for the admin console) |
| `USER#<userId>` | `OWNED#<createdAt>#<id>` | `{ id }`: projects this person owns. `INDEXED` marks that older projects were added |
| `P#<id>` | `META` | `Project` (title, question, status, error, ownerId, runtime) |
| `P#<id>` | `PAPER#<paperId>` | `Paper` (metadata, pinned, full-text flags) |
| `P#<id>` | `INSIGHT#<paperId>` | `PaperInsight` (objective, method, findings, limitations, claims, engine) |
| `P#<id>` | `PROGRESS` | `{ analyzed, total, batches }`, written only by the batch ledger |
| `P#<id>` | `GRAPH` | `EvidenceGraph` (themes × stance links, consensus, engine) |
| `P#<id>` | `GAPS` | `Gap[]` (kind, rationale, question, paperIds, confidence) |
| `P#<id>` | `REVIEW` | `Review` (markdown, citations, coverage, variant, rating, experiment run) |
| `P#<id>` | `NOTE#<ts>#<id>` | `Note` (note / hypothesis / decision) |
| `P#<id>` | `MEMORY` | `MemoryDigest` (summary, open questions, linked papers) |
| `P#<id>` | `MONITOR` | `MonitorState` (active, interval, checks, new paper ids) |
| `P#<id>` | `LOG#<ts>#<rand>` | Workflow log line, rendered as the live pipeline trace |
| `P#<id>` | `DATASET` | `DatasetAnalysis` (columns, numeric summaries, correlations, regressions, tests, preview, ≤200-row sample) |
| `P#<id>` | `MANUSCRIPT` | `Manuscript` (markdown, engine, editedAt) |
| `P#<id>` | `FIGURE#<figureId>` | `Figure` (kind: mermaid/molecule/chart/table/image, title, caption, source) |
| `P#<id>` | `SCREENING#<paperId>` | `ScreeningDecision` (include/exclude/maybe, reason, notes) |
| `P#<id>` | `VOTE#<paperId>#<userId>` | `ScreeningVote`: one reviewer's own decision. `SCREENING#` holds the combined result |
| `P#<id>` | `MEMBER#<userId>` | `ProjectMember` (name, email, role) |
| `P#<id>` | `ASSIGN#<paperId>` | `PaperAssignment` (who is responsible for the paper) |
| `P#<id>` | `INVITE#<token>` | `ProjectInvite` (project-side copy) |
| `INVITE#<token>` | `META` | `ProjectInvite`, removed atomically when accepted |
| `USER#<userId>` | `PROJECT#<id>` | `{ projectId }`: projects shared with this person |
| `P#<id>` | `ANNOTATION#<ts>#<id>` | `Annotation` (paper page, quote, note) |
| `P#<id>` | `SHARE#<token>` | `ShareLink` (project-side copy) |
| `P#<id>` | `COMMENT#<ts>#<id>` | `Comment` (general/review/manuscript/figure target, reply parent, resolved state) |
| `P#<id>` | `INTEGRITY#<paperId>` | `IntegrityResult` (retraction/parody check + local flags) |

### Draft history

| pk | sk | value |
|---|---|---|
| `HISTORY#<projectId>` | `META#<doc>#<ts>#<id>` | `DraftVersion` (author, source, name), without the text |
| `HISTORY#<projectId>` | `BODY#<id>` | `{ markdown }`: the text of that version |

Every change to the review or manuscript goes through `src/lib/history.ts`, which records the version before it replaces the draft. History has its own partition so that polling the project does not load it. Saves by one person within 5 minutes share a version. A save based on an outdated draft returns 409.

### Live editing

| pk | sk | value |
|---|---|---|
| `LIVE#<projectId>#<doc>` | `SEED`, `U#<id>` | Yjs updates; merged together they are the current text |
| `LIVE#<projectId>#<doc>` | `SEQ`, `INFO`, `STATE#<stamp>`, `BEGIN`, `LOCK` | Update count, last save, and the state at that save |
| `LIVE#<projectId>#<doc>` | `WHO#<userId>`, `PEER#<clientId>` | Who typed since the last save, and who is here now |
| `HISTORY#<projectId>` | `STAMP#<doc>` | The draft's current stamp, so watching for changes does not load the text |

Projects with more than one member edit drafts live. Browsers exchange [Yjs](https://yjs.dev) updates with `POST /api/projects/[id]/live/[doc]`: about once a second with company, every two seconds alone, less often in a background tab. Updates can be merged in any order and any number of times, which is what makes this work on servers that share only the table. The text is saved to the draft and its history every 5 seconds and when someone leaves. Changes made elsewhere (a guest, a restore, a regeneration) are merged in. The protocol is described at the top of `src/lib/live.ts`.

### Reference managers

| pk | sk | value |
|---|---|---|
| `USER#<userId>` | `REFERENCES#<provider>` | Account name and the encrypted Zotero key or Mendeley tokens |
| `P#<id>` | `REFLINK` | `ReferenceLink`: the collection this project is kept in step with, and whose account it uses |
| `P#<id>` | `REFLOCK` | Set while a sync runs |
| `REFPAIRS#<projectId>` | `<provider>#<collectionId>#<itemKey>` | `{ paperId }`: items already exchanged |

`src/lib/reference-sync.ts` only ever adds. Credentials are sealed with AES-256-GCM under `KLARITY_SECRET`, bound to their owner, and never sent to the browser.

### Notifications

| pk | sk | value |
|---|---|---|
| `INBOX#<userId>` | `<ts>#<id>` | `Notification`, the newest 100 per person |
| `USER#<userId>` | `CONTACT` | `{ email }`, only when the address is confirmed |
| `USER#<userId>` | `NOTIFY` | Email choices and the unsubscribe token |
| `USER#<userId>` | `MAILED#<projectId>` | When comments in that project were last emailed |
| `UNSUBSCRIBE#<token>` | `META` | `{ userId }` |
| `DIGEST` | `<userId>` | People who want the weekly summary |

`src/lib/notifications.ts` checks membership when it sends, never tells people about their own actions, and never fails the action that caused it. Comment and reply emails are limited to one per project in 10 minutes.

### Cache (shared across projects)

| pk | sk | value |
|---|---|---|
| `CACHE#INSIGHT#<hash>` | `ENTRY` | LLM paper analysis, kept 90 days. The hash covers the model and exact prompt, so new text, prompt or model is a miss |
| `CACHE#SEARCH#<hash>` | `ENTRY` | Discovery results for a normalised question, kept 24 hours |

Abstract-only analyses are shared by all projects. For uploaded PDFs the owner id is part of the hash, so results stay within one account. Heuristic results are never cached, and the research monitor never reads the search cache. Entries also outlive the project that created them, until they expire. See `src/lib/cache.ts`.

### Figure assets (uploaded images)

| pk | sk | value |
|---|---|---|
| `FIG#<projectId>#<figureId>` | `META` | `{ mime, size, chunks }` |
| `FIG#<projectId>#<figureId>` | `CHUNK#<0000…>` | `{ data }` base64 chunk (≤200k chars per item) |
| `TEXT#<projectId>#<paperId>` | `META`, `PAGE#<0001…>` | `{ pages }` and the text of each PDF page |

With `KLARITY_BUCKET` set, images and PDF text go to S3 instead, under `projects/<id>/figures/` and `projects/<id>/text/`. Reads try S3 first and then the table, so older files keep working. The bucket stays private: `src/lib/files.ts` reads it on the server and the routes check access. PDF text that older versions kept in the project's own partition is moved the first time the project is opened.

### Shares, feedback, profiles

| pk | sk | value |
|---|---|---|
| `SHARE#<token>` | `META` | `ShareLink` (public lookup copy) |
| `FEEDBACK` | `<createdAt>#<id>` | `{ id, kind, message, path, userId, email, createdAt, resolved? }` |
| `PROFILE#<userId>` | `META` | Profile / avatar metadata used by `/api/profile/avatar` |

### Billing (Paddle)

| pk | sk | value |
|---|---|---|
| `BILLING#<accountId>` | `CUSTOMER` | `BillingCustomer` (Paddle customer id, email) |
| `BILLING#<accountId>` | `SUBSCRIPTION#<subscriptionId>` | `Subscription` (status, price, interval, period, cancel flags) |
| `CUSTOMER#<customerId>` | `ACCOUNT` | `{ accountId }` (webhook → account resolution) |
| `SUB#<subscriptionId>` | `META` | `Subscription` (subscription-id lookup) |
| `SUB#<subscriptionId>` | `ACCOUNT` | `{ accountId }` |

Plan is always derived server-side from active subscriptions (`active`, `trialing`, `past_due` with an unexpired period). Free: 1 project, 25 papers per library; Pro: unlimited projects and papers, full-text PDFs, dataset analysis, full manuscript, research monitor. See [BILLING.md](./BILLING.md).

## 5. The research workflow (all 12 Inngest primitives)

```
research/project.created
  └─► research-pipeline  [throttle, cancelOn]
        1 step.run  validate-project ─────────── NonRetriableError if invalid / no papers (fail fast)
        2 step.run  discover-literature ───────── OpenAlex→arXiv; RetryAfterError on 429
        3 step.run  save-library  (pin top-3 cited)
        4 step.sendEvent fan-out-analysis ─────────► research/paper.analyze × N
        5 step.waitForEvent await-library-approval (research/library.approved, match data.projectId, timeout → auto-approve)
        6 step.invoke synthesize-evidence ─────────► synthesize-evidence fn (graph + gaps)
        7 group.experiment review-style { thematic | debate } (weighted 50/50)
        8 step.score citation-coverage
        9 step.sendEvent start-monitor ───────────► research/monitor.start

research/paper.analyze ──► analyze-paper      [concurrency key=projectId, priority pinned→+120s]
                              └─ step.run summarise → step.sendEvent research/paper.analyzed
research/paper.analyzed ─► evidence-ledger    [batchEvents maxSize 5 / 5s, key=projectId] → PROGRESS
research/monitor.start ──► research-monitor   [cancelOn project.deleted] loop: step.sleep(interval) → search(fromDate)
research/notes.updated ──► memory-reindex     [debounce 5s key=projectId] → MEMORY digest
```

| # | Primitive | Where | Product reason |
|---|---|---|---|
| 1 | Durable steps `step.run` | every function | Discovery, each LLM call and each save is retried on its own and never repeated |
| 2 | Fail fast `NonRetriableError` | `validate-project`, empty discovery | Don't burn retries on a question with no literature |
| 3 | Invoke `step.invoke` | pipeline → `synthesize-evidence` | Synthesis is reusable on its own (re-run after the monitor adds papers) |
| 4 | Wait for event `step.waitForEvent` | `await-library-approval` | The researcher curates the library before synthesis (human in the loop) |
| 5 | Sleep & cancel `step.sleep` + `cancelOn` | `research-monitor`, pipeline | Watch for new papers daily; stop everything when a project is deleted |
| 6 | Concurrency keys | `analyze-paper` `{limit: 3, key: event.data.projectId}` | One project can't starve others of LLM capacity |
| 7 | Throttling | `research-pipeline` `{limit: 5, period: "1m"}` | Respect OpenAlex/arXiv rate limits. arXiv requests also take turns, three seconds apart on all servers together (`src/lib/sources/turns.ts`) |
| 8 | Debounce | `memory-reindex` `{period: "5s", key: event.data.projectId}` | Re-digest memory once after a burst of note edits |
| 9 | Fan-out | `step.sendEvent` × N papers | Analyse papers in parallel |
| 10 | Priority | `analyze-paper` `priority.run: "event.data.pinned ? 120 : 0"` | Most-cited papers are analysed first, so the UI fills with what matters |
| 11 | Batching | `evidence-ledger` `batchEvents {maxSize: 5, timeout: "5s"}` | One progress write per batch instead of per paper |
| 12 | Experiments / evals | `group.experiment("review-style")` + `step.score` (`scoreMiddleware` in `src/inngest/client.ts`) | Learn which review style researchers prefer (coverage score + 👍/👎 rating) |

Constraints checked against the v4 docs:
- `batchEvents` cannot be combined with `priority`, `cancelOn` or `debounce`. That's why the ledger is its own function.
- `waitForEvent` takes either `match` or `if`, not both.

**Inline fallback:** if neither `INNGEST_DEV` nor `INNGEST_EVENT_KEY` is set, the API runs a simplified in-process version of the same steps. This lets users run the app without Inngest; the trace shows `runtime: inline`.

## 6. AI layer

- `src/lib/ai/client.ts`: OpenAI-compatible `chat/completions` with `response_format: json_object` pointed at Fireworks (`LLM_BASE_URL`, `LLM_MODEL`).
  - Output is validated with Zod. On bad JSON it asks once more, then falls back to a deterministic heuristic.
  - 429 and 5xx responses throw a transient error so Inngest retries with backoff.
- Capabilities (`src/lib/ai/intelligence.ts`): `analyzePaper`, `buildEvidenceGraph` (themes × stance), `findGaps`, `writeReview(variant)` (citations checked against the numbered reference list, coverage computed), `digestMemory`, manuscript drafting.
- Project Q&A (`src/lib/ask.ts`): answers questions about a project from its bundle, with heuristic fallback; powers the Dash assistant.
- Figure generation (`src/lib/figures-ai.ts`, `POST /api/projects/[id]/figures/generate`): turns plain-language descriptions or pasted data into figures — diagrams (Mermaid generated server-side), molecules (PubChem lookup, SMILES, or AI-built structures and reaction SMILES), charts (pasted CSV/TSV/Markdown → spec with inline rows; AI picks type and axes) and tables (deterministic parsing or AI extraction from prose). Pasted numbers are never altered by the model.
- Every artifact records `engine: "llm" | "heuristic"`, and the UI shows which one produced it.
- Dash (`src/components/mascot/`): the 3D mascot is a rig-driven behaviour engine over the production GLB — idle life, autonomous activities, hover/click/focus interaction, and workflow-aware reactions driven by React Query project status transitions (see [QA-REPORT.md](./QA-REPORT.md)).

## 7. API surface

### Klarity app

| Method | Route | Purpose |
|---|---|---|
| GET/POST | `/api/projects` | List / create (emits `research/project.created`; quota + plan gates) |
| GET/DELETE | `/api/projects/[id]` | Bundle / delete (emits `research/project.deleted`) |
| POST | `/api/projects/[id]/approve` | Emits `research/library.approved` |
| POST | `/api/projects/[id]/notes` | Add a note (emits `research/notes.updated`) |
| GET/POST | `/api/projects/[id]/explore` | Search and add papers manually |
| POST | `/api/projects/[id]/papers/import`, `…/[paperId]/fulltext` | BibTeX/RIS import, full-text PDF upload (Pro) |
| GET/POST/PATCH/DELETE | `/api/projects/[id]/figures…`, `…/figures/generate`, `…/figures/upload`, `…/figures/[figureId]/image` | Figures CRUD, AI generation, image upload/serve |
| GET/POST | `/api/projects/[id]/dataset` | Dataset analysis from pasted data (JSON) or CSV upload (Pro) |
| POST | `/api/projects/[id]/manuscript` | Draft the full manuscript (Pro) |
| POST | `/api/projects/[id]/review`, `…/review/rating` | Re-write review / 👍👎 → experiment score |
| POST/GET | `/api/projects/[id]/screening`, `…/annotations`, `…/integrity`, `…/monitor/check` | Screening trail, annotations, retraction checks, monitor |
| POST/GET/PATCH/DELETE | `/api/projects/[id]/share`, `…/comments` | Share links and comments |
| GET | `/api/projects/[id]/export`, `/api/projects/[id]/pdf` | DOCX/PDF/LaTeX/Markdown/JATS/BibTeX/RIS export |
| POST | `/api/projects/[id]/ask`, `/api/ask` | Project Q&A (Dash assistant) |
| GET | `/api/billing`, `/api/billing/checkout`, `/api/billing/portal`, `POST /api/billing/webhook` | Plan/limits, Paddle transaction, customer portal, signed webhook sync |
| GET | `/api/pubchem?query=` | Compound lookup for molecule figures |
| GET/POST | `/api/feedback` | In-app feedback → `FEEDBACK` |
| GET/POST | `/api/profile/avatar` | Profile avatar |
| GET | `/api/health` | Storage, LLM, auth, billing, Inngest mode |
| GET/POST | `/api/inngest` | Inngest serve endpoint |
| GET | `/api/share/[token]`, `…/comments`, `…/manuscript`, `…/figures/[figureId]/image` | Public share-link read/comment endpoints |

### Klarity Admin app

| Method | Route | Purpose |
|---|---|---|
| GET | `/` | Password gate or dashboard (Overview, Projects, Subscriptions, Feedback, Analytics) |
| POST | `/api/auth/login`, `/api/auth/logout` | HMAC session cookie |
| GET | `/api/overview` | Projects, papers, accounts, subscriptions, feedback aggregates from `KlarityTable` |
| GET/DELETE | `/api/projects/[id]` | Inspect / delete a project and all its records (papers, comments, figures, logs, share tokens, index entry) |
| GET | `/api/subscriptions` | Subscriptions, customers and account plans |
| POST | `/api/subscriptions/[id]/cancel` | Cancel at period end via Paddle (when `PADDLE_API_KEY` is set) |
| GET/PATCH | `/api/feedback/[id]` | List / mark feedback resolved |
| GET | `/api/analytics` | PostHog top events and unique users (when configured) |

## 8. Repo layout

```
klarity/
  src/
    app/
      page.tsx                     landing (pricing, journey, Dash hero)
      (auth)/sign-in, sign-up, reset-password
      (workspace)/projects/        list + [id] workspace (tabbed: library, explore, screening, evidence, gaps, review, memory, monitor, figures, data, paper, integrity, share)
      share/[token]/               public shared-project view
      api/                         route handlers (see §7)
    components/
      workspace/                   tab components (FiguresTab, DataTab, …)
      mascot/                      Mascot3D (three.js GLB) + behaviour engine
      onboarding/                  guided tour
      billing/, auth/, ui/, …
    inngest/                       client, events, functions
    lib/
      schemas.ts                   Zod contracts
      store.ts, repo.ts            DynamoDB / local-file store + record access
      ai/                          Fireworks client + intelligence prompts
      figures-ai.ts, pubchem.ts    AI figure generation, compound lookup
      data-analysis.ts             CSV/TSV/Markdown parsing, stats, tests
      billing.ts, paddle*.ts       entitlements, checkout, webhook, portal
      auth.ts, access.ts, security.ts, limits.ts, rate-limit.ts
      sources/                     openalex, arxiv, semanticscholar
  public/mascot/dash.glb           production Dash model
  public/demo/                     deck, playbook, poster, video
  docs/                            ARCHITECTURE, BILLING, DESIGN_SYSTEM, SETUP, QA-REPORT, PLAN
  amplify.jsonc                    Amplify Gen 3 app config (auth backend, deploy commands)
  <your-env-file>         non-secret Amplify env vars

klarity-admin/                     separate Next.js app (own Amplify Gen 3 deployment)
  src/app/                         dashboard pages + API routes
  src/lib/auth.ts, db.ts           HMAC admin session, direct DynamoDB access
  src/components/                  LoginForm, AdminDashboard, ui
```
