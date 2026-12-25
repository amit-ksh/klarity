# Klarity

**Read less, cite everything.** Klarity is an AI research workspace for PhD students. Give it a research question and it finds papers, extracts their findings, connects evidence across studies, surfaces research gaps and drafts a literature review where every citation opens the sentence it came from.

**Live:** https://klarity-oam9t2.amplify.app

## Demo

[![Watch the Klarity demo](public/og/klarity-og.png)](public/demo/klarity-demo.mp4)

*Click to watch the narrated walkthrough: question → papers → evidence → gaps → cited review → paper draft.*

## Features

- **Discover & Explore**: papers from OpenAlex, arXiv and Semantic Scholar, found for you or searched by hand.
- **Library**: extracted findings per paper, with PDF upload for page-level excerpts.
- **Evidence & Gaps**: themes, contradictions, research gaps and an evidence graph.
- **Review**: a structured literature review with clickable, source-linked citations.
- **Figures & Data**: AI-built diagrams, molecules, charts and tables; statistics on pasted or uploaded data.
- **Paper**: a full manuscript with figures and tables in the text and 8 citation styles, exportable as DOCX, PDF, LaTeX, JATS XML, BibTeX or RIS.
- **Teams**: roles, separate screening decisions, live co-editing, version history and @mentions.
- **Zotero & Mendeley**: keep a project's library in step with a collection.
- **Integrity & sharing**: retraction checks, pre-submission checks, read-only share links and comments.
- **Memory, Monitor & Dash**: project notes, a scheduled literature monitor, and Dash, a 3D research bunny.
- **Accounts & billing**: email/password auth and Free/Pro plans through Paddle.

More detail in [docs/FEATURES.md](docs/FEATURES.md).

## Architecture

![Klarity architecture](docs/architecture.png)

Two Next.js apps on AWS Amplify Gen 3 share one DynamoDB table: the Klarity workspace and the password-gated [admin console](https://github.com/amit-ksh/klarity-admin). Inngest Cloud orchestrates the research pipeline; Fireworks AI, the literature sources, PubChem and Paddle are called server-side; PostHog collects product events. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

**Stack:** Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · TanStack Query · Zod · three.js · Inngest · Fireworks AI · Paddle · PostHog · AWS Amplify Gen 3 · DynamoDB

## Quick start

Requires Node.js 20+.

```bash
cp .env.example .env.local     # every key is optional
npm install
npm run dev                    # http://localhost:4317
```

No keys needed to try it: without `LLM_API_KEY` a built-in heuristic analyst stands in for the LLM, without `KLARITY_TABLE` data goes to a local `.data/` folder, and without `OPENALEX_API_KEY` discovery falls back to arXiv. `GET /api/health` shows which modes are active.

- **Inngest**: set `INNGEST_DEV=1` and run `npm run dev:inngest` for the durable workflow; otherwise the pipeline runs inline.
- **Sign-in**: run under `aws amplifygen3 local run`, or copy the backend URL and key from `aws amplifygen3 backend info -e production` into `.env.local`.
- **Offline demo**: `KLARITY_FIXTURES=1` uses a fixed 12-paper set.

## Test

```bash
KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1 npm run start   # terminal 1
npm run test:e2e                                                                  # terminal 2
```

Other suites: `test:e2e:features`, `:research`, `:figures`, `:collab`, `:auth`, `:billing`, `:live`, `:inngest`, `:quota`, `:llm`, `:deployed`. CI runs typecheck, build and the inline suite on every push.

## Deploy

```bash
aws amplifygen3 deploy --env production --yes
```

First-time setup, secrets, Inngest and Paddle webhooks: [docs/AMPLIFY.md](docs/AMPLIFY.md).

## Docs

- [SETUP.md](docs/SETUP.md): accounts, keys and AWS checklist
- [ARCHITECTURE.md](docs/ARCHITECTURE.md): apps, data model, Inngest workflow, API surface
- [AMPLIFY.md](docs/AMPLIFY.md): deployment
- [BILLING.md](docs/BILLING.md): Paddle catalog, webhooks and plan gates
- [SECURITY.md](docs/SECURITY.md): how Klarity is protected
- [COMPLIANCE.md](docs/COMPLIANCE.md): SOC 2, HIPAA and privacy readiness
- [FEATURES.md](docs/FEATURES.md): feature notes
- [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md): design tokens and components
- [QA-REPORT.md](docs/QA-REPORT.md): Dash mascot audit

## License

[PolyForm Noncommercial 1.0.0](LICENSE): free for personal, research, education and other noncommercial use. Commercial use is not permitted without a separate license from the author.
