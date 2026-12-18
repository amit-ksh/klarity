# Environment setup checklist

What you need to run Klarity locally and, optionally, deploy your own copy. Secrets live in `.env.local` locally or in Amplify Gen 3 secrets in production — never in the repo.

## 1. Prerequisites

- Node.js 20+ and npm.
- Optional: Docker (local Amplify auth stack), the Inngest Dev Server, an AWS account for deployment.

## 2. Local environment

```bash
cp .env.example .env.local
npm install
npm run dev          # http://localhost:4317
```

Every key is optional:

- With `LLM_API_KEY` empty the app uses the built-in heuristic analyst (no AI calls).
- Without `KLARITY_TABLE` data is stored in a local `.data/` folder.
- Without `OPENALEX_API_KEY` discovery falls back to arXiv.
- For sign-in locally, run the app under the Amplify local backend (`aws amplifygen3 local run`) so the auth env vars are injected.

See the [README](../README.md) for runtime modes, switches and test commands.

## 3. Service keys

| Service | Variable(s) | Notes |
|---|---|---|
| Fireworks AI | `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` | Create an API key in the Fireworks dashboard. Any OpenAI-compatible endpoint works; `npm run models` lists models available to your key. |
| OpenAlex | `OPENALEX_API_KEY` | Free key from openalex.org; recommended to avoid anonymous rate limits. |
| Inngest | `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | Not needed locally (Dev Server); required for the deployed app. Sync `https://<your-app-url>/api/inngest` in the Inngest dashboard. |
| Paddle | `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`, `PADDLE_PRO_*` IDs | Sandbox account for development. Point the webhook destination at `https://<your-app-url>/api/billing/webhook`. |
| PostHog | `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | Optional analytics; a no-op without a key. |

Never paste secret values into issues, chats or commits.

## 4. Deploying your own copy (optional)

1. Configure the AWS CLI with credentials that can create Amplify Gen 3 apps and DynamoDB tables in your chosen region.
2. Follow the **Deploy (AWS Amplify Gen 3)** section in the [README](../README.md) to create the app, set secrets/variables and deploy.
3. Verify with `GET /api/health` and the deployed smoke checks.

Never commit `.env.local` or `.secrets/`.
