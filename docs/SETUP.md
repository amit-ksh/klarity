# Environment setup checklist

Do these before implementation starts on **2026-12-14**. Items marked 🧑 need you, because they involve accounts, payment or secrets. Items marked ✅ are already done.

## Already in place (checked 2026-12-13)

- ✅ Node 24, npm 11, AWS CLI 2.43, GitHub CLI (logged in), Nexus CLI v0.12.8
- ✅ SST **v4.17** installed as a dev dependency; `sst.config.ts` typechecks against v4
- ✅ `sst.config.ts` targets **us-east-1** using the AWS profile **`klarity`**
- ✅ `.env.local` created from `.env.example`, with empty keys

## 1. 🧑 AWS: dedicated `klarity` profile (≈10 min)

1. AWS Console → IAM → Users → **Create user** `klarity-deployer`. Console access is not needed.
2. Permissions: attach **AdministratorAccess**. SST creates IAM roles, Lambda, CloudFront, S3 and DynamoDB, and a narrower policy will cost you debugging time during a hackathon. If you'd rather not grant admin, use a separate AWS account under your Organization.
3. User → Security credentials → **Create access key** → "Command Line Interface".
4. On this machine:
   ```bash
   aws configure --profile klarity
   # Access key / Secret key: from step 3
   # Default region: us-east-1
   # Output: json
   aws sts get-caller-identity --profile klarity   # should print the new user
   ```
5. **Budget alarm** (recommended): Billing → Budgets → *Monthly cost budget* of $10 with an email alert at 80%.

Nothing is deployed until Dec 14, so no AWS resources exist yet.

## 2. 🧑 Fireworks AI: app inference + Nexus (≈10 min)

1. Register for the buildathon at ultra-fast-buildathon.fireworks.ai using the **same email** as your Nexus account.
2. Choose the model mode: **Open only** or **Open + closed** (needs your own Claude/Codex keys).
3. `nexus login`. Check that `nexus claude` starts in this folder. All feature work from Dec 14 runs through it.
4. fireworks.ai → Settings → **API Keys** → create a key for the app's own AI calls.
   - Put it in `.env.local` as `LLM_API_KEY=`.
   - `LLM_MODEL` defaults to `accounts/fireworks/models/deepseek-v4p1-flash`, which is verified with the current key. If your account cannot use it, run `npm run models` and pick another instruction-tuned model with JSON mode.

## 3. 🧑 OpenAlex: literature search (≈2 min)

- Get a free key at openalex.org/rest-api, then add it to `.env.local` as `OPENALEX_API_KEY=`.
- Anonymous search was already rate-limited when tested on Dec 13. arXiv is the fallback.

## 4. 🧑 Inngest (≈5 min)

- **Local:** no account needed. `npm run dev:inngest` runs the Dev Server, and `INNGEST_DEV=1` is already set in `.env.local`.
- **Cloud** (needed for deploy, the Inngest submission, and experiment/score views):
  1. Sign up at app.inngest.com and create the app **klarity**.
  2. Copy the **Event Key** and **Signing Key** from the *Production* environment.
  3. Keep them for step 6; they don't go in `.env.local`.

## 5. 🧑 Hackathon registrations

- [ ] Merry Shipmas: app.merryshipmas.com. Pick "Your idea, your call".
- [ ] Fireworks Buildathon: HackerSquad. Pick a track (Startup recommended).
- [ ] Inngest 12 Days: the build-a-thon form needs the public URL and repo, so do it after Dec 14.

## 6. Dec 14: first deploy

Run these yourself so secrets never pass through chat. In Claude Code, prefix each command with `!`.

The deploy targets the **`klarity` AWS profile in `us-east-1`** (`sst.config.ts`). If that profile does not exist yet, create it first:

```bash
aws configure --profile klarity     # access key, secret, region us-east-1, output json
aws sts get-caller-identity --profile klarity
```

Pick a model your Fireworks key can actually use. `deepseek-v4p1-flash` is verified with the current key; other catalog entries can return `404 Model not found` if they are not deployed on the account:

```bash
# list models available to the key (prints ids, never the key)
node -e 'const fs=require("fs");const e=Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>/^[A-Z]/.test(l)).map(l=>{const i=l.indexOf("=");return [l.slice(0,i),l.slice(i+1)]}));fetch(e.LLM_BASE_URL.replace(/\/$/,"")+"/models",{headers:{Authorization:"Bearer "+e.LLM_API_KEY}}).then(r=>r.json()).then(j=>console.log((j.data||[]).map(m=>m.id).join("\n")))'
export LLM_MODEL="accounts/fireworks/models/<available-model>"
```

Set the four secrets (the CLI prompts for each value, so nothing lands in shell history):

```bash
npx sst secret set LlmApiKey        --stage prod
npx sst secret set OpenAlexApiKey   --stage prod
npx sst secret set InngestEventKey  --stage prod
npx sst secret set InngestSigningKey --stage prod
```

Or pipe them from `.env.local` in Git Bash:

```bash
set -a; . ./.env.local; set +a
npx sst secret set LlmApiKey        "$LLM_API_KEY"        --stage prod
npx sst secret set OpenAlexApiKey   "$OPENALEX_API_KEY"   --stage prod
npx sst secret set InngestEventKey  "$INNGEST_EVENT_KEY"  --stage prod
npx sst secret set InngestSigningKey "$INNGEST_SIGNING_KEY" --stage prod
```

Deploy (use `MONITOR_INTERVAL=2m` for the demo cadence):

```bash
LLM_MODEL="$LLM_MODEL" MONITOR_INTERVAL=2m npm run deploy   # prints the CloudFront URL
```

Verify the deployed app and table:

```bash
curl -s https://<url>/api/health
# expect: storage "dynamodb", runtime "inngest", inngest "configured", llm true
AWS_PROFILE=klarity KLARITY_TABLE=KlarityTable AWS_REGION=us-east-1 npm run test:dynamo
```

Then in Inngest Cloud, go to Apps → **Sync new app** and enter `https://<url>/api/inngest`.
Use the **Production** environment's Event Key and Signing Key (the ones set above), then run one project on the live URL and check the trace, experiment and score views.

## 7. Dec 14: repository

- `git init`, then create a **public** GitHub repo (the Inngest rules require one): `gh repo create klarity --public --source . --push`
- Before the first commit, check that `.env.local`, `.sst` and `.data` are ignored. They are in `.gitignore`.

## What gets created in AWS (on deploy)

| Resource | Purpose | Idle cost |
|---|---|---|
| DynamoDB table `KlarityTable` (on-demand) | All app data | ~$0 |
| Lambda functions (server, image optimiser, revalidation) | Next.js SSR + API + `/api/inngest` | ~$0 |
| CloudFront distribution + S3 bucket | CDN + static assets | ~$0 |
| SSM parameters | SST secrets | $0 |
| SST bootstrap (S3 state bucket, ECR) | One-time per account/region | ~$0 |
