# Amplify deployment

## Gen3 — working (primary)

**https://klarity-oam9t2.amplify.app**  
Account **652086271768**, region **ap-southeast-2**

- Amplify Gen3 app **`klarity`**, frontend-only, Next.js 16.5.1 via `npx @aws-amplifygen3/adapter-nextjs`.
- Config: `amplify.jsonc` (`install: npm ci`, `build: npx @aws-amplifygen3/adapter-nextjs`, `output_directory: .amplify`).
- Env vars/secrets: `aws amplifygen3 var upload` / `var set --secret` (production environment). The runtime receives them — unlike classic Amplify.
- Role permissions mode: `full`; DynamoDB `KlarityTable` in the same account/region.
- Verified: `/api/health` → `storage: dynamodb`, `llm: true`, `runtime: inngest`; `/`, `/projects`, `/design` → 200; security headers and PostHog live.
- **Pending:** sync Inngest Cloud to `https://klarity-oam9t2.amplify.app/api/inngest`, then run the deployed E2E.
- Deploy: `aws amplifygen3 deploy --env production --yes --profile actionbox --region ap-southeast-2`.
- The clean `klarity.amplify.app` domain is still reserved by Amplify after deleting the old app; the recreated app has the `-oam9t2` suffix.
- Git is not connected in Gen3 (local source deploy). To auto-deploy on push, install the AWS Amplify GitHub App and run `aws amplifygen3 app edit --git https://github.com/amit-ksh/klarity --git-branch main`.

## Classic Amplify Hosting — not functional on Next 16

The Next.js 16.5.1 build **succeeds** and Amplify serves the pages when the
branch is created with the `Next.js - SSR` framework:

- https://ssr-test.d1hv58u567ey7h.amplifyapp.com

However, the SSR compute runtime **does not receive Amplify environment
variables**. `/api/health` stays at `storage: local-files`, `runtime: inline`,
`llm: false` even after:

- setting env vars on the app and branch (`update-app` / `update-branch`),
- assigning a custom SSR Compute role with DynamoDB and SSM read,
- writing the values directly to `/amplify/<appId>/<branch>/` in SSM,
- rebuilding several times.

This matches Amplify's documented support boundary: Amplify Hosting supports
Next.js 12–15. Next 16 is outside it.

**Recommendation:** keep the working CloudFront/Lambda deployment, or downgrade
to Next 15 before using Amplify. The app is named **Klarity** in Amplify, but the
hostname stays `d1hv58u567ey7h.amplifyapp.com`; a readable domain needs a custom
domain (this account has no Route 53 hosted zone).

The sections below document the attempted setup and can be reused after a
Next 15 downgrade.

## Working branch

### 1. SSR Compute role (DynamoDB access)

The app needs to read/write the existing DynamoDB table. Run:

```bash
cd /d/personal/apps/klarity

aws iam create-role \
  --role-name klarity-amplify-ssr \
  --assume-role-policy-document file://infra/amplify-ssr-trust.json \
  --profile klarity

aws iam attach-role-policy \
  --role-name klarity-amplify-ssr \
  --policy-arn arn:aws:iam::aws:policy/AmazonDynamoDBFullAccess \
  --profile klarity

aws amplify update-branch \
  --app-id d1hv58u567ey7h \
  --branch-name ssr-test \
  --compute-role-arn arn:aws:iam::344323018165:role/klarity-amplify-ssr \
  --profile klarity --region us-east-1
```

If the role already exists, skip `create-role` and just attach the policy.

### 2. Secrets

Add these in **Amplify → Klarity → Hosting → Environment variables** for the
`ssr-test` branch (values from `.env.local`):

| Variable | Source |
|---|---|
| `LLM_API_KEY` | `.env.local` |
| `OPENALEX_API_KEY` | `.env.local` |
| `INNGEST_EVENT_KEY` | `.env.local` |
| `INNGEST_SIGNING_KEY` | `.env.local` |

The non-secret variables are already set on the app and branch:
`NODE_VERSION=22`, `KLARITY_TABLE=klarity-prod-KlarityTableTable-zznnmsos`,
`KLARITY_RUNTIME=inngest`, `KLARITY_FIXTURES=0`,
`LLM_BASE_URL=https://api.fireworks.ai/inference/v1`,
`LLM_MODEL=accounts/fireworks/models/deepseek-v4p1-flash`,
`MONITOR_INTERVAL=2m`, `MAX_PROJECTS_PER_DAY=25`, `MAX_ACTIVE_PROJECTS=5`.

### 3. Rebuild and verify

```bash
aws amplify start-job --app-id d1hv58u567ey7h --branch-name ssr-test \
  --job-type RELEASE --profile klarity --region us-east-1

curl -s https://ssr-test.d1hv58u567ey7h.amplifyapp.com/api/health
# expect: storage "dynamodb", llm true, runtime "inngest"
```

### 4. Inngest Cloud

Sync `https://ssr-test.d1hv58u567ey7h.amplifyapp.com/api/inngest` in
app.inngest.com (Production environment), then run:

```bash
BASE_URL=https://ssr-test.d1hv58u567ey7h.amplifyapp.com npm run test:e2e:deployed
```

## Notes

- Amplify officially documents Next.js 12–15. Next 16.5.1 builds and serves SSR
  on this branch, but it is outside the supported range.
- No Route 53 hosted zones exist in the account. A human-readable URL such as
  `klarity.example.com` needs a custom domain in Amplify → Domain management.
- `amplify.yml` was removed so Amplify uses its default Next.js SSR pipeline.
  With a custom build spec, Amplify deployed `.next` as static files and every
  route returned 404.
