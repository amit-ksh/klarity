# Account migration — Klarity → 652086271768 / ap-southeast-2

Status: **migrated and verified** — target app live at `https://klarity-oam9t2.amplify.app`,
deployed E2E **18/18**. Old `klarity` apps and the SST stack are removed; only `actionbox`
remains to migrate.

## Inventory

**Target account 652086271768**

- Gen3 `ap-southeast-2`: `klarity` — `https://klarity-oam9t2.amplify.app` (verified)
- Gen3 `us-east-1`: **blocked by the organization SCP** (`p-2b1edt2t` explicitly denies Amplify/AmplifyGen3)
- Classic Amplify `ap-southeast-2`: none
- Classic Amplify `us-east-1`: blocked by the same SCP

**Source account 344323018165**

- Gen3 `us-east-1`: `actionbox` only (the remaining app to migrate)
- Gen3 `ap-southeast-2`: none
- Both old `klarity` apps and the empty Sydney table are deleted.
- The SST stack and all its resources are removed, including the previously retained
  `klarity-prod-KlarityTableTable-zznnmsos` table.

> The target account cannot host Amplify in `us-east-1`. Any app from the source account must be recreated in **ap-southeast-2**.

## 1. Free the global `klarity` name and recreate the target app

Run from the repo in Git Bash:

```bash
cd /d/personal/apps/klarity

# Delete both old-account klarity apps and the empty old Sydney table
aws amplifygen3 app delete --app klarity --region us-east-1 --profile klarity --yes
aws amplifygen3 app delete --app klarity --region ap-southeast-2 --profile klarity --yes
aws dynamodb delete-table --table-name KlarityTable --region ap-southeast-2 --profile klarity

# Delete the suffixed target app so it can be recreated with the clean name
aws amplifygen3 app delete --app klarity --region ap-southeast-2 --profile actionbox --yes

# Wait until both names are gone (expect "not found")
sleep 15
aws amplifygen3 app get --app klarity --region us-east-1 --profile klarity
aws amplifygen3 app get --app klarity --region ap-southeast-2 --profile actionbox

# Recreate in the target account; the URL should become https://klarity.amplify.app
aws amplifygen3 create --name klarity --region ap-southeast-2 --profile actionbox --role-permissions-mode full --yes
```

> The brand spelling is **klarity**. If you literally want `karity.amplify.app`, use `--name karaty` in `create` and update the commands below.

Re-add the non-secret env vars:

```bash
aws amplifygen3 var upload infra/amplify-sydney.env \
  --env production --secrets "" \
  --region ap-southeast-2 --profile actionbox
```

Add the secrets + PostHog key (values from `.env.local`, never printed):

```bash
printf '%s' "$(sed -n 's/^LLM_API_KEY=//p' .env.local | tr -d '\r')"         | aws amplifygen3 var set LLM_API_KEY         --secret --env production --region ap-southeast-2 --profile actionbox
printf '%s' "$(sed -n 's/^OPENALEX_API_KEY=//p' .env.local | tr -d '\r')"    | aws amplifygen3 var set OPENALEX_API_KEY    --secret --env production --region ap-southeast-2 --profile actionbox
printf '%s' "$(sed -n 's/^INNGEST_EVENT_KEY=//p' .env.local | tr -d '\r')"   | aws amplifygen3 var set INNGEST_EVENT_KEY   --secret --env production --region ap-southeast-2 --profile actionbox
printf '%s' "$(sed -n 's/^INNGEST_SIGNING_KEY=//p' .env.local | tr -d '\r')" | aws amplifygen3 var set INNGEST_SIGNING_KEY --secret --env production --region ap-southeast-2 --profile actionbox
aws amplifygen3 var set NEXT_PUBLIC_POSTHOG_KEY "$(sed -n 's/^NEXT_PUBLIC_POSTHOG_KEY=//p' .env.local | tr -d '\r')" --env production --region ap-southeast-2 --profile actionbox
```

Deploy and verify:

```bash
aws amplifygen3 deploy --env production --yes --region ap-southeast-2 --profile actionbox
curl -s https://klarity.amplify.app/api/health
```

Then sync Inngest Cloud to `https://klarity.amplify.app/api/inngest`.

## 2. IAM users and profiles

Run with the `actionbox` profile (target account), then configure the local profiles
in a **separate terminal** so the secret keys are never pasted into chat.

```bash
# App / data identity
aws iam create-user --user-name klarity-app --profile actionbox
aws iam put-user-policy --user-name klarity-app \
  --policy-name KlarityTableAccess \
  --policy-document file://infra/iam/klarity-app-policy.json --profile actionbox
aws iam create-access-key --user-name klarity-app --profile actionbox

# Developer: create projects/resources, no IAM or billing
aws iam create-user --user-name amit-dev --profile actionbox
aws iam attach-user-policy --user-name amit-dev \
  --policy-arn arn:aws:iam::aws:policy/PowerUserAccess --profile actionbox
aws iam attach-user-policy --user-name amit-dev \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess-Amplify --profile actionbox
aws iam create-access-key --user-name amit-dev --profile actionbox

# Admin: IAM + billing
aws iam create-user --user-name amit-admin --profile actionbox
aws iam attach-user-policy --user-name amit-admin \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess --profile actionbox
aws iam attach-user-policy --user-name amit-admin \
  --policy-arn arn:aws:iam::aws:policy/job-function/Billing --profile actionbox
aws iam create-access-key --user-name amit-admin --profile actionbox
```

Then, in a normal terminal (not `!`):

```bash
aws configure --profile klarity-app   # keys from create-access-key, region ap-southeast-2, json
aws configure --profile amit-dev
aws configure --profile amit-admin
```

Notes:

- `klarity-app` is for local scripts/CI; the deployed Gen3 app uses its own execution role.
- `amit-dev` can create most resources and deploy Amplify, but cannot manage IAM or billing.
- `amit-admin` is the IAM/billing administrator. Enable MFA in the IAM console.
- Billing console access for IAM users must be enabled once by the account root.
- If `amit-dev` cannot create a Gen3 app (IAM role creation), use `amit-admin` or attach a scoped
  `iam:CreateRole`/`iam:PassRole` policy for the Amplify service roles.

## 3. Prompt to migrate other apps

Paste this into a new Claude/agent session:

> Migrate the AWS Amplify Gen3 app `actionbox` from account **344323018165** (`us-east-1`) to account **652086271768** (`ap-southeast-2`).
>
> Context:
> - Source credentials: AWS profile `klarity` (account 344323018165).
> - Target credentials: AWS profile `actionbox` (account 652086271768, `AccountFullAccessRole`).
> - The target account has an SCP that **explicitly denies Amplify/AmplifyGen3 in `us-east-1`**. Deploy only to `ap-southeast-2`.
>
> Steps:
> 1. Inventory the source app: repository/branch, `amplify.jsonc`, environment variables, secrets, backend database, DynamoDB tables, S3 buckets, custom domains and webhooks.
> 2. Create the app in the target account/`ap-southeast-2` with the same name (or a suffix if the global name is taken).
> 3. Migrate data: `pg_dump`/`pg_restore` for the Gen3 Postgres database, DynamoDB export/import, and `aws s3 sync` for buckets.
> 4. Set env vars/secrets with `aws amplifygen3 var upload` and `var set --secret`; deploy; verify pages, API, auth and data.
> 5. Update Inngest, custom domains and webhooks to the new URL.
> 6. Delete the source app only after the target app is verified.
>
> Never print secret values; use `--secret` or stdin. Do not touch the `klarity` app.

## 4. Old-account cleanup

- Both source `klarity` Gen3 apps, the empty source Sydney table, and the entire us-east-1
  SST stack (CloudFront/Lambda/DynamoDB/SQS/S3/IAM/SSM) are removed.
- Keep `actionbox` until it is migrated.
- SST bootstrap (`sst-state`, `sst-asset`, ECR) and old CloudWatch log groups remain;
  remove them only after confirming no other SST app uses the bootstrap.
