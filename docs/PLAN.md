# Klarity — Build Plan

> Your research. Connected. Understood. Continuously updated.

Status: **M0 done (scaffold + plan, 2026-12-13).** Implementation starts **2026-12-14** inside Fireworks Nexus (Nexus access opens that day) (see [HACKATHONS.md](./HACKATHONS.md#fireworks-ultra-fast-buildathon)).

Related docs: [HACKATHONS.md](./HACKATHONS.md) · [ARCHITECTURE.md](./ARCHITECTURE.md) · [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)

---

## 1. Product scope for the hackathon week

Klarity is an AI research workspace for PhD students. For the hackathons we ship **one complete loop**, not the whole vision:

> Enter a research question → papers are discovered → each paper is analysed → the researcher approves the library → evidence is connected across papers → research gaps are surfaced → a citation-backed literature review draft is written → a monitor keeps watching for new papers.

| Feature (from the brief) | In scope this week | Notes |
|---|---|---|
| Research Discovery | ✅ | OpenAlex (primary) + arXiv (fallback). No PDF upload yet. |
| Paper Intelligence | ✅ | Objective, method, findings, limitations, future work, atomic claims. |
| Evidence Graph | ✅ | Themes ↔ papers with *supports / contradicts / mixed* edges. |
| Literature Review Builder | ✅ | Two styles (thematic, debate) run as an A/B experiment. Markdown export. |
| Research Gap Finder | ✅ | Contradictions, methodological, population, temporal, unexplored. |
| Research Monitor | ✅ | Periodic re-search for newer papers; alerts in the workspace. |
| Research Memory | ✅ (light) | Notes / hypotheses / decisions, AI-digested into a living summary. |
| Auth, billing, teams | ❌ | Single anonymous workspace. Pricing shown on the landing page only. |
| PDF upload / full-text | ❌ | Post-hackathon (S3 + text extraction). |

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
- [ ] `src/lib/repo.ts`: project / paper / insight / log records on top of `store.ts` (draft: `docs/drafts/repo.ts.txt`)
- [ ] `POST/GET /api/projects`, `GET/DELETE /api/projects/[id]` with zod validation
- [ ] Projects page: list + create form (TanStack Query mutation, optimistic insert)
- [ ] `npx sst secret set …` for all secrets; `npm run deploy`; record the URL in README
- [ ] Inngest Cloud app synced to `https://<url>/api/inngest`

### M2 — Discovery & intelligence
- [ ] `src/lib/sources/openalex.ts`, `arxiv.ts` (draft: `docs/drafts/literature.ts.txt`)
- [ ] `src/lib/ai/client.ts` (OpenAI-compatible, Fireworks default) + `intelligence.ts` heuristics (drafts in `docs/drafts/`)
- [ ] Inngest: `research-pipeline` (validate → discover → save → fan-out), `analyze-paper`, `evidence-ledger`
- [ ] Workspace: Library tab with per-paper insight cards; live Pipeline trace (polling `GET /api/projects/[id]`)

### M3 — Synthesis
- [ ] `POST /api/projects/[id]/approve` → `research/library.approved`
- [ ] `synthesize-evidence` invoked function → graph + gaps
- [ ] `group.experiment("review-style")` thematic vs debate + `step.score("citation-coverage")`
- [ ] Evidence Graph view (SVG force layout + framer-motion), Gaps view, Review view (markdown render, copy/export)

### M4 — Memory & Monitor
- [ ] Notes API → `research/notes.updated` → debounced `memory-reindex`
- [ ] `research-monitor`: loop of `step.sleep(MONITOR_INTERVAL)` + search with `fromDate`, `cancelOn` project deletion
- [ ] Monitor tab with "new since last visit" badges

### M5 — Ship
- [ ] Landing page: orb hero, the 8-step journey, pricing table from the brief
- [ ] Review rating buttons (feeds experiment evaluation)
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
PDF upload (S3) and full-text claims · auth (Cognito) · teams & shared projects · Zotero/BibTeX import & export · citation styles (APA/IEEE) · embeddings-based related-work search · Stripe plans from the brief.
