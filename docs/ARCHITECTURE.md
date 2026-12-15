# Klarity — Architecture

## 1. Stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 16** (App Router), React 19, TypeScript | One deployable for the UI, API routes and the Inngest endpoint |
| Styling | **Tailwind CSS 4** (`@theme` tokens in `src/app/globals.css`) | Tokens from [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) |
| Data fetching | **TanStack Query 5** | Polls the project bundle while the workflow runs |
| Validation | **Zod 4** (`src/lib/schemas.ts`) | API input, LLM output and stored-record contracts |
| Motion | **framer-motion** | Graph transitions, pipeline trace, hero orbs. *No three.js unless a 3D view earns its place.* |
| Workflows | **Inngest v4** (`inngest` SDK, `createFunction({ id, triggers, … }, handler)`) | Durable, observable research pipeline (all 12 primitives) |
| AI | **Fireworks AI** via an OpenAI-compatible client (`LLM_BASE_URL`, `LLM_MODEL`) | Hackathon alignment. Swap to Nebius by changing the base URL. |
| Literature | **OpenAlex** (primary), **arXiv** (fallback) | Free, broad coverage, abstracts and citation counts |
| Infra | **AWS via SST v3**: CloudFront + Lambda (OpenNext) + S3 assets + **DynamoDB** | "Keep infra on AWS" |

## 2. AWS deployment

```
Browser ──► CloudFront ──► Lambda (Next.js server, OpenNext) ──► DynamoDB  (KlarityTable: pk/sk)
                │                     ▲
                └─► S3 (static assets)│  POST /api/inngest (one request per step)
                                      │
                              Inngest Cloud ◄── events (inngest.send)
                                      │
                    Fireworks API / OpenAlex / arXiv  (outbound from Lambda)
```

- `sst.config.ts` declares the table, the Next.js site and four secrets: `LlmApiKey`, `OpenAlexApiKey`, `InngestEventKey`, `InngestSigningKey`.
- Deploy with `npx sst secret set <Name> <value> --stage prod`, then `npm run deploy`.
- Inngest calls back into the Lambda per step. Each step is a separate short invocation, so Lambda timeouts are not an issue.
- Local dev uses the same code. If `KLARITY_TABLE` is unset, `src/lib/store.ts` writes JSON files under `.data/`, so no AWS account is needed.
- Later: S3 bucket for PDF uploads, Cognito for auth.

## 3. Data model (single DynamoDB table)

Records are small and independent, so parallel workflow steps never read-modify-write the same item.

| pk | sk | value |
|---|---|---|
| `PROJECTS` | `<createdAt>#<id>` | `{ id }` (index of projects) |
| `P#<id>` | `META` | `Project` (title, question, status, runtime) |
| `P#<id>` | `PAPER#<paperId>` | `Paper` |
| `P#<id>` | `INSIGHT#<paperId>` | `PaperInsight` (objective, method, findings, limitations, claims…) |
| `P#<id>` | `PROGRESS` | `{ analyzed, total, batches }`, written only by the batch ledger |
| `P#<id>` | `GRAPH` / `GAPS` / `REVIEW` | Synthesis artifacts |
| `P#<id>` | `NOTE#<ts>#<id>` | `Note` (note / hypothesis / decision) |
| `P#<id>` | `MEMORY` / `MONITOR` | Memory digest, monitor state |
| `P#<id>` | `LOG#<ts>#<rand>` | Workflow log line, rendered as the live pipeline trace |

Types live in `src/lib/schemas.ts`. `ProjectBundle` is the single read model the workspace UI polls.

## 4. The research workflow (all 12 Inngest primitives)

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
research/paper.analyzed ─► evidence-ledger    [batchEvents maxSize 10 / 5s, key=projectId] → PROGRESS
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
| 7 | Throttling | `research-pipeline` `{limit: 5, period: "1m"}` | Respect OpenAlex/arXiv rate limits |
| 8 | Debounce | `memory-reindex` `{period: "5s", key: event.data.projectId}` | Re-digest memory once after a burst of note edits |
| 9 | Fan-out | `step.sendEvent` × N papers | Analyse papers in parallel |
| 10 | Priority | `analyze-paper` `priority.run: "event.data.pinned ? 120 : 0"` | Most-cited papers are analysed first, so the UI fills with what matters |
| 11 | Batching | `evidence-ledger` `batchEvents {maxSize: 10, timeout: "5s"}` | One progress write per batch instead of per paper |
| 12 | Experiments / evals | `group.experiment("review-style")` + `step.score` (`scoreMiddleware` in `src/inngest/client.ts`) | Learn which review style researchers prefer (coverage score + 👍/👎 rating) |

Constraints checked against the v4 docs:
- `batchEvents` cannot be combined with `priority`, `cancelOn` or `debounce`. That's why the ledger is its own function.
- `waitForEvent` takes either `match` or `if`, not both.

**Inline fallback:** if neither `INNGEST_DEV` nor `INNGEST_EVENT_KEY` is set, the API runs a simplified in-process version of the same steps. This lets judges and users run the app without Inngest; the trace shows `runtime: inline`.

## 5. AI layer

- `src/lib/ai/`: OpenAI-compatible `chat/completions` with `response_format: json_object`.
  - Output is validated with zod.
  - On bad JSON it asks once more, then falls back to a deterministic heuristic.
  - 429 and 5xx responses throw a transient error so Inngest retries with backoff.
- Capabilities:
  - `analyzePaper`
  - `buildEvidenceGraph` (themes × stance)
  - `findGaps`
  - `writeReview(variant)`, with citations checked against the numbered reference list and coverage computed
  - `digestMemory`
- Every artifact records `engine: "llm" | "heuristic"`, and the UI shows which one produced it.
- Reference implementations: `docs/drafts/*.ts.txt`, written Dec 13 as design notes. Re-implement them during build week.

## 6. API surface (planned)

| Method | Route | Purpose |
|---|---|---|
| GET/POST | `/api/projects` | List / create (emits `research/project.created`) |
| GET/DELETE | `/api/projects/[id]` | Bundle / delete (emits `research/project.deleted`) |
| POST | `/api/projects/[id]/approve` | Emits `research/library.approved` |
| POST | `/api/projects/[id]/notes` | Add a note (emits `research/notes.updated`) |
| POST | `/api/projects/[id]/review/rating` | 👍/👎 on the review → experiment score |
| GET | `/api/health` | Storage, LLM and Inngest mode ✅ |
| GET/POST/PUT | `/api/inngest` | Inngest serve endpoint ✅ |

## 7. Repo layout

```
src/
  app/
    page.tsx                     landing
    (workspace)/layout.tsx       icon rail + canvas
    (workspace)/projects/        list, [id] workspace
    api/{health,inngest,projects}/
  components/ui/                 Logo, Tag, Panel, Button…
  inngest/{client,events,functions}.ts
  lib/{schemas,store}.ts         contracts + AWS/local storage
  lib/sources/                   openalex, arxiv
  lib/ai/                        client + intelligence
docs/                            this plan
sst.config.ts                    AWS infra
```
