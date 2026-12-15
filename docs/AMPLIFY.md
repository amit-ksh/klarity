# Amplify deployment

Status: **Next.js 16.5.1 SSR works on Amplify Hosting** when the branch is created
with the framework set to `Next.js - SSR`. The working branch is `ssr-test`:

- https://ssr-test.d1hv58u567ey7h.amplifyapp.com

The default domain (`https://d1hv58u567ey7h.amplifyapp.com`) still points at the
`main` branch, which was created before the framework was set and therefore
deployed as static files. Recreate `main` with the SSR framework once the
`ssr-test` branch is fully configured.

## Remaining manual steps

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
