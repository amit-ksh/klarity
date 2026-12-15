# Klarity — Build Plan

> Your research. Connected. Understood. Continuously updated.

Status: **M0 done (2026-12-13). M1–M4 implemented and verified locally (2026-12-15). Deployed to AWS (2026-12-15); Inngest Cloud sync is the remaining setup step.** Demo video and outreach remain (see [HACKATHONS.md](./HACKATHONS.md#fireworks-ultra-fast-buildathon)).

Related docs: [HACKATHONS.md](./HACKATHONS.md) · [ARCHITECTURE.md](./ARCHITECTURE.md) · [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)

---

## 1. Product scope for the hackathon week

Klarity is an AI research workspace for PhD students. For the hackathons we ship **one complete loop**, not the whole vision:

> Enter a research question → papers are discovered → each paper is analysed → the researcher approves the library → evidence is connected across papers → research gaps are surfaced → a citation-backed literature review draft is written → a monitor keeps watching for new papers.

| Feature (from the brief) | In scope this week | Notes |
|---|---|---|
| Research Discovery | ✅ | OpenAlex (primary) + arXiv (fallback). |
| Paper Intelligence | ✅ | Objective, method, findings, limitations, future work, atomic claims; full-text analysis with page-level excerpts when a PDF is uploaded. |
| Evidence Graph | ✅ | Themes ↔ papers with *supports / contradicts / mixed* edges. |
| Literature Review Builder | ✅ | Two styles (thematic, debate) run as an A/B experiment. Markdown export. |
| Research Gap Finder | ✅ | Contradictions, methodological, population, temporal, unexplored. |
| Research Monitor | ✅ | Periodic re-search for newer papers; alerts in the workspace. |
| Research Memory | ✅ (light) | Notes / hypotheses / decisions, AI-digested into a living summary. |
| PDF upload / full-text | ✅ (local) | `unpdf` page-by-page extraction, stored per page, re-analysis and page-level provenance; 5 MB limit. Not yet deployed. |
| Data analysis | ✅ (local) | CSV descriptive statistics, Pearson correlations and preview; feeds Methods/Results. Not yet deployed. |
| Full manuscript | ✅ (local) | Abstract → Conclusion draft from review, graph, gaps, memory and dataset; clickable citations and references. Not yet deployed. |
| Auth, billing, teams | ❌ | Single anonymous workspace. Local profile/settings pages; real auth post-hackathon. Pricing shown on the landing page only. |

**Out of scope:** collaboration, institution plans, a public API, mobile layouts beyond "works".

## 2. Milestones

Dates are 2026-12. All times aim to finish **before** the earliest deadline (Merry Shipmas, Dec 20 07:59 UTC).

| # | When | Deliverable | Done when |
|---|---|---|---|
| **M0** | Dec 13 | Scaffold, configs, design tokens, plan docs | `npm run build` passes ✅ |
| **M1** | Dec 14–15 | Projects CRUD (API + zod), DynamoDB store, **first AWS deploy via SST** | Public URL live; create/list/delete projects |
| **M2** | Dec 15–16 | Discovery + Paper Intelligence + core Inngest pipeline (steps, fan-out, concurrency, throttle, priority, batching, fail-fast) | New project fills its library and analyses papers live |
| **M3** | Dec 16–18 | Approval gate (waitForEvent), Evidence Graph (invoke), Gap Finder, Review A/B experiment + scoring | Full loop produces a review with citations |
| **M4** | Dec 18 | Research Memory (debounce) + Research Monitor (sleep / cancelOn) | Notes digest updates; monitor finds new papers on a short demo interval |
| **M5** | Dec 18–19 | Landing page, motion polish, empty/error states, demo video, real-user outreach | Video recorded; ≥5 outside users tried it |
| **S1** | Dec 19 | Submit **Merry Shipmas** | Before Dec 20 07:59 UTC |
| **S2** | Dec 20 | Submit **Fireworks Buildathon** (HackerSquad + video) | Before Dec 21 07:59 UTC |
| **S3** | Dec 21–22 | Inngest polish (Cloud deploy, traces screenshot, "weird" pitch), public GitHub repo | Before Dec 23 |

Dec 17 is the Fireworks rest day: use it for user outreach and recording, not new features.

## 3. Task breakdown

### M1 — Foundation
- [x] `src/lib/repo.ts`: project / paper / insight / log records on top of `store.ts` (draft: `docs/drafts/repo.ts.txt`)
- [x] `POST/GET /api/projects`, `GET/DELETE /api/projects/[id]` with zod validation
- [x] Projects page: list + create form (TanStack Query mutation, optimistic navigation)
- [ ] `npx sst secret set …` for all secrets; `npm run deploy`; record the URL in README
- [ ] Inngest Cloud app synced to `https://<url>/api/inngest`

### M2 — Discovery & intelligence
- [x] `src/lib/sources/openalex.ts`, `arxiv.ts` (draft: `docs/drafts/literature.ts.txt`)
- [x] `src/lib/ai/client.ts` (OpenAI-compatible, Fireworks default) + `intelligence.ts` heuristics (drafts in `docs/drafts/`)
- [x] Inngest: `research-pipeline` (validate → discover → save → fan-out), `analyze-paper`, `evidence-ledger`
- [x] Workspace: Library tab with per-paper insight cards; live Pipeline trace (polling `GET /api/projects/[id]`)

### M3 — Synthesis
- [x] `POST /api/projects/[id]/approve` → `research/library.approved`
- [x] `synthesize-evidence` invoked function → graph + gaps
- [x] `group.experiment("review-style")` thematic vs debate + `step.score("citation-coverage")`
- [x] Evidence Graph view (SVG links + framer-motion), Gaps view, Review view (markdown render, copy/export)

### M4 — Memory & Monitor
- [x] Notes API → `research/notes.updated` → debounced `memory-reindex`
- [x] `research-monitor`: loop of `step.sleep(MONITOR_INTERVAL)` + search with `fromDate`, `cancelOn` project deletion
- [x] Monitor tab with "new since last visit" badges and an on-demand check

### M5 — Ship
- [x] Landing page: orb hero, the 8-step journey, pricing table from the brief
- [x] Review rating buttons (feeds experiment evaluation)
- [ ] Demo video (≤3 min): question → live trace → graph → gaps → review
- [ ] Outreach: PhD Discord/Slack groups, r/PhD, university friends; collect feedback in-app

## 4. Risks & mitigations

| Risk | Mitigation |
|---|---|
| OpenAlex anonymous search is rate-limited (seen 2026-12-13) | Free `OPENALEX_API_KEY`; arXiv fallback; Inngest throttle + `RetryAfterError` |
| LLM outages / bad JSON | zod validation, one re-ask, then deterministic heuristic fallback; app runs with no key at all |
| Fireworks rule: "new project started during build week" | Scaffold only before Dec 14; disclose it; all feature code written through Nexus (see HACKATHONS.md) |
| Inngest experiments/scoring are beta and not shown in Dev Server | Verify in Inngest Cloud on Dec 18; screenshot for the pitch |
| Lambda cold starts / timeouts | Every LLM call is its own Inngest step (separate request) |
| Scope creep | Anything not in §1 goes to the "post-hackathon" list below |

## 5. Post-hackathon backlog
Direct-to-S3 PDF upload (for files over 5 MB) · auth (Cognito) · teams & shared projects · Zotero/BibTeX import & export · citation styles (APA/IEEE) · embeddings-based related-work search · Stripe plans from the brief.

## 6. Verification (2026-12-15)

All local suites pass against the production build. The app defaults to port **4317**; 3000, 8000 and 3210 are used by other local projects on this machine.

| Suite | Covers | Result |
|---|---|---|
| `npm run test:e2e` (inline + fixtures) | Validation, discovery, 12-paper analysis, approval gate, graph, gaps, review + citations, rating, notes/memory, monitor check, list/delete, all pages | **54/54** |
| `npm run test:e2e:features` | PDF upload → 2-page extraction → page-level claim provenance; CSV stats/correlations; full manuscript with references and dataset | **24/24** |
| `npm run test:e2e:billing` | Paddle sandbox transaction, signed webhook lifecycle, Free/Pro entitlements and gates | **13/13** |
| `npm run test:e2e:live` (OpenAlex) | Live discovery → analysis → synthesis → review, then cleanup | **9/9** |
| `npm run test:e2e:inngest` (Dev Server) | Durable pipeline, batching, waitForEvent, invoke, experiment, sleep, monitor, rating→score | **22/22** |
| `npm run test:e2e:quota` (caps on) | Active-project cap returns 429 with a clear message | **4/4** |
| `npm run test:e2e:llm` (Fireworks) | Real inference: 12 insights, evidence graph and cited review from the LLM | **10/10** |
| Deployed E2E (Amplify Gen3, account 652086271768) | Full loop through Inngest Cloud + security headers + cross-origin block | **18/18** |

```bash
# inline + deterministic fixtures
KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1 npm run start   # terminal 1
npm run test:e2e                                          # terminal 2
npm run test:e2e:features                                 # PDF / CSV / manuscript

# live literature
KLARITY_RUNTIME=inline KLARITY_FIXTURES=0 KLARITY_AUTH_DISABLED=1 npm run start
npm run test:e2e:live

# durable Inngest workflow
KLARITY_RUNTIME=inngest KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1 npm run start
npm run dev:inngest
npm run test:e2e:inngest
```

Two bugs found and fixed by the tests: parallel analysis workers raced on the progress record (now an atomic increment), and Windows rejected concurrent file renames (now serialised per file with retry).

## 7. Product-gap pass (2026-12-15)

- **Rating → experiment score:** the pipeline now writes its Inngest run id with the review; the rating API emits `research/review.rated`; `review-rated` calls `inngest.score({ runId, … })`. Inline mode stores the rating and logs that no run is available.
- **Cost protection:** `MAX_PROJECTS_PER_DAY` (25) and `MAX_ACTIVE_PROJECTS` (5), both disableable with `0`; the projects API returns 429 with a clear message.
- **Landing page:** now includes the 8-step journey and the pricing table. Pricing lives in `src/lib/pricing.ts` — **placeholder numbers pending the product brief**.
- **CI:** `.github/workflows/ci.yml` runs typecheck, build and the inline E2E on every push/PR.
- **DynamoDB:** `npm run test:dynamo` verifies put/get/query/delete and the nested `ADD` used by the progress ledger against a real table (run after deploy).
- **Source verification:** every atomic claim and evidence link has a **Verify** action; review citations `[n]` are clickable. The source sheet shows the fact, paper metadata, engine, the exact abstract excerpt and an Open source link, with APA/BibTeX copy.
- **Monitor demo cadence:** documented as `MONITOR_INTERVAL=2m` (default `1d`).

## 8. Open decisions (2026-12-15)

- **AWS profile:** resolved — the `klarity` profile authenticates as `klarity-deployer` in account `344323018165` (`us-east-1`) with CloudFormation/DynamoDB/Lambda/SSM/S3 access. The stack is deployed; Inngest Cloud sync remains.
- **LLM model:** resolved — `accounts/fireworks/models/deepseek-v4p1-flash` is accessible with the current key. `npm run test:e2e:llm` passes 10/10 (12/12 insights, graph and review from the LLM, 100% citation coverage).
- **Pricing:** `src/lib/pricing.ts` holds provisional tiers, accepted for the build week; revisit with the product brief after the hackathon.

## 9. Deployment (2026-12-15)

| Item | Value |
|---|---|
| Primary URL | https://klarity-oam9t2.amplify.app (Amplify Gen3) |
| Fallback URL | removed — old SST stack in account 344323018165 |
| Region / account | `ap-southeast-2` / `652086271768` |
| Compute | Amplify Gen3 (Next.js adapter) |
| Data | DynamoDB `KlarityTable` (`ap-southeast-2`) |
| Secrets | Amplify Gen3 environment variables (secrets) |

Verified: `/api/health` reports `storage: dynamodb`, `llm: true`, `runtime: inngest`, `fixtures: false`; `/`, `/projects`, `/design` return 200; `npm run test:dynamo` passes 4/4 against the deployed table.

**Verified:** `/api/health` reports `storage: dynamodb`, `llm: true`, `runtime: inngest`, `fixtures: false`; `/`, `/projects`, `/design` return 200; security headers and PostHog are live; Inngest Cloud is synced and the deployed E2E passes **18/18**.

**Build note:** Next 16.5.1 is the latest security-patched release, but its optional wasm32 image packages cannot install on x64. `scripts/patch-next-image-wasm.mjs` (run via `postinstall`) creates safe stubs so OpenNext's bundler resolves them; `images.unoptimized` is set and the app does not use `next/image`.
