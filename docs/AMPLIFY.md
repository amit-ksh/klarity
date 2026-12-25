# Deploying on AWS Amplify Gen 3

Klarity is a Next.js 16 app deployed with **AWS Amplify Gen 3** (`aws amplifygen3`), configured by `amplify.jsonc`.

## How it is set up

- **Hosting**: Amplify Gen 3 runs `npm ci` and `npx @aws-amplifygen3/adapter-nextjs`, then serves the output in `.amplify/` behind CloudFront.
- **Auth**: the production environment enables the Amplify Gen 3 auth backend (email/password). Amplify injects `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` into the app.
- **Data**: a single DynamoDB table with a `pk`/`sk` layout (`KLARITY_TABLE`). Without it, local development uses `.data/` files.
- **Deploy**: configure your own AWS CLI credentials and region, then run `aws amplifygen3 deploy --env production --yes` from the repo root.
- **Variables and secrets**: `aws amplifygen3 var set <NAME> --secret --env production` for secrets; `aws amplifygen3 var upload <file> --env production --secrets ""` for non-secret variables. Changes take effect on the next deploy.
- **URL**: Amplify may add a suffix to the app name if the bare name is reserved globally. Take the production URL from the CLI output (`aws amplifygen3 app get`).
- **Git**: deployments are manual from local source. To auto-deploy on push, connect the repo in the Amplify console or with `aws amplifygen3 app edit --git <repo-url> --git-branch main`.

## Notes

- Use **Amplify Gen 3**. Classic Amplify Hosting (Gen 1) documents Next.js 12–15 support; Next.js 16 is outside that range and its SSR runtime does not reliably receive Amplify environment variables.
- A custom domain can be attached with `aws amplifygen3 domain add <domain> -e production`; add the DNS records it prints at your DNS provider, then verify with `aws amplifygen3 domain verify`.
- Never commit `.env.local`, `.secrets/` or secret values. Keep secrets in Amplify variables, not in `NEXT_PUBLIC_*` names.

# Step by step

The app is defined by `amplify.jsonc` (hosting + email/password auth); Amplify runs `npm ci` then `npx @aws-amplifygen3/adapter-nextjs` and serves `.amplify/`. Configure your own AWS CLI credentials and region first — the commands below use whatever account, region and profile your CLI is set up for.

## First-time setup

```bash
# 1. Create the app (if it does not exist yet)
aws amplifygen3 app create --name klarity

# 2. Set secrets (prompted, never stored in the repo)
aws amplifygen3 var set LLM_API_KEY --secret --env production
aws amplifygen3 var set OPENALEX_API_KEY --secret --env production
aws amplifygen3 var set INNGEST_EVENT_KEY --secret --env production
aws amplifygen3 var set INNGEST_SIGNING_KEY --secret --env production
aws amplifygen3 var set PADDLE_API_KEY --secret --env production
aws amplifygen3 var set PADDLE_WEBHOOK_SECRET --secret --env production
aws amplifygen3 var set NEXT_PUBLIC_PADDLE_CLIENT_TOKEN <token> --env production
aws amplifygen3 var set NEXT_PUBLIC_POSTHOG_KEY <project-api-key> --env production

# 3. Non-secret variables (table name, runtime, LLM base/model, limits…) — see .env.example
aws amplifygen3 var upload <your-env-file> --env production --secrets ""
```

Data: the production app uses a DynamoDB table with a `pk`/`sk` single-table layout (`KLARITY_TABLE` switches the app from the local file store to DynamoDB).

Files (recommended): keep uploaded images and PDF text in a private S3 bucket instead of the table. New buckets are encrypted and block public access by default; the second command makes the block explicit.

```bash
aws s3api create-bucket --bucket <bucket> --region <region> --create-bucket-configuration LocationConstraint=<region>  # omit the last option in us-east-1
aws s3api put-public-access-block --bucket <bucket> --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws amplifygen3 var set KLARITY_BUCKET <bucket> --env production
```

Add the two S3 statements from `infra/iam/klarity-app-policy.json` to the app's role before setting the variable. `/api/health` then reports `files: s3`.

Email (optional): notifications are emailed through Amazon SES. Verify a sender address or domain in SES, request production access (new accounts can only email verified addresses), add the `KlarityEmail` statement from `infra/iam/klarity-app-policy.json` to the app's role, then:

```bash
aws amplifygen3 var set EMAIL_FROM "Klarity <notifications@your-domain>" --env production
```

Set `NEXT_PUBLIC_SITE_URL` too if you use a custom domain, because emails link to it.

Zotero and Mendeley sync (optional): set `KLARITY_SECRET` to at least 32 random characters. It encrypts the stored credentials, so keep it stable: changing it means everyone has to reconnect. That is all Zotero needs. For Mendeley, register an app at https://dev.mendeley.com/myapps.html with the redirect URL `https://<your-app-url>/api/connections/mendeley/callback`, then set `MENDELEY_CLIENT_ID` and `MENDELEY_CLIENT_SECRET`. The redirect is built from `NEXT_PUBLIC_SITE_URL`, so both must match.

Cached analyses, usage counters, log lines and audit entries carry an `expiresAt` attribute. The app ignores expired ones by itself; turn on TTL once so DynamoDB also deletes them:

```bash
aws dynamodb update-time-to-live --table-name <table> \
  --time-to-live-specification "Enabled=true, AttributeName=expiresAt"
```

Inngest Cloud: after the first deploy, sync the app to `https://<your-app-url>/api/inngest` (the Inngest dashboard's sync button or the Dev Server sync). The production runtime is `KLARITY_RUNTIME=inngest`.

Paddle: the webhook destination must point at `https://<your-app-url>/api/billing/webhook` with the events `transaction.completed`, `subscription.created`, `subscription.updated`, `subscription.canceled`, `customer.created`, `customer.updated`. Sandbox and production catalogs have different product/price IDs — set the matching `PADDLE_*_ID` vars for the environment you deploy.

Limits and health details (optional, with safe defaults): `FREE_PROJECTS_PER_MONTH` (3), `AI_DAILY_ALLOWANCE_FREE` (60), `AI_DAILY_ALLOWANCE_PRO` (600) and `HEALTH_KEY`. `PADDLE_PRO_PRODUCT_ID` and both price ids must be right, because only those count as Pro. See `.env.example`.

Production accounts confirm their email address. The shared sender stops at 100 emails a day for the whole AWS account, so set your own mail server (`platform.customEmail.smtp` in `amplify.jsonc`) before a launch.

## Deploy a change

```bash
git push origin main
aws amplifygen3 deploy --env production --yes
```

Deploys are manual (no git auto-deploy). Environment-variable changes take effect on the next deploy, so redeploy after `var set` / `var upload`. Take the app URL from the CLI output, not from this file.

## Verify a deployment

```bash
curl -s https://<your-app-url>/api/health
npm run test:e2e:deployed:smoke     # unauthenticated smoke checks against the live app
npm run test:dynamo                 # DynamoDB smoke check (uses your configured AWS credentials)
```

`/api/health` should report `dynamodb`, `llm: true`, `runtime: inngest`, `auth: true`, `billing: true`.

## Production notes

- `LLM_TIMEOUT_MS=180000` is recommended in production so Fireworks has time to finish long manuscript drafts; the manuscript token budget is 9000.
- `MONITOR_INTERVAL=1d` keeps the literature monitor stable in production; shorten it for demos.
- Never put secrets in `NEXT_PUBLIC_*` variables or commit `.env.local` / `.secrets/`.
