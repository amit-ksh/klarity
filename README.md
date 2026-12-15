# Klarity

**Your research. Connected. Understood. Continuously updated.**

Klarity is an AI research workspace for PhD students. The name is a play on *clarity*: it turns a pile of papers into a clear picture of what the evidence says. It discovers papers, extracts their findings, connects evidence across studies, surfaces research gaps and drafts citation-backed literature reviews.

> Status: **scaffold** (M0). See [docs/PLAN.md](docs/PLAN.md).

## Docs
- [SETUP.md](docs/SETUP.md): accounts, keys and AWS profile checklist (start here)
- [PLAN.md](docs/PLAN.md): scope, milestones, tasks, risks
- [HACKATHONS.md](docs/HACKATHONS.md): Merry Shipmas · Fireworks Buildathon · Inngest 12 Days requirements and checklists
- [ARCHITECTURE.md](docs/ARCHITECTURE.md): AWS infra, data model, the 12-primitive Inngest workflow
- [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md): tokens, type, components, motion

## Stack
Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · TanStack Query · Zod · framer-motion · Inngest v4 · Fireworks AI · AWS (SST: Lambda + CloudFront + DynamoDB)

## Run locally
```bash
cp .env.example .env.local     # keys are optional; the app falls back to heuristics
npm install
npm run dev                    # http://localhost:3000
npm run dev:inngest            # Inngest Dev Server → http://localhost:8288
```
`GET /api/health` reports the active storage, LLM and Inngest modes.

## Deploy (AWS)
```bash
npx sst secret set LlmApiKey <fireworks-key> --stage prod
npx sst secret set OpenAlexApiKey <key> --stage prod
npx sst secret set InngestEventKey <key> --stage prod
npx sst secret set InngestSigningKey <key> --stage prod
npm run deploy
```
Then sync `https://<url>/api/inngest` in Inngest Cloud.
