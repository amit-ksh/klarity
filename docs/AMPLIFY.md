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
