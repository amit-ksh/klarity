# Claude Code session that used the `aws-amplify` skill on Klarity

Source: the Claude Code transcript for this repo, session `f6bc659d-…`, 2026-12-15. This file keeps only the command shapes. All variable values are omitted.

## Skill invocation

| Time (UTC) | Tool call |
|---|---|
| 2026-12-15T17:33:16Z | `Skill(aws-amplify)`, args: "Add Amplify Gen 3 backend auth (sign-in) to an existing Next.js App Router app, replacing Clerk; client and server-side session usage, env vars, deployment" |

## What the skill drove next

| Time (UTC) | Command | Result |
|---|---|---|
| 17:33:48Z | `aws amplifygen3 local backend add` | Added the Gen 3 backend (managed Postgres + auth) to `amplify.jsonc` |
| 17:38:06Z | `aws amplifygen3 local run` | Local stack (Postgres, auth, dev server) for sign-up / sign-in testing |
| 17:43:46Z | `aws amplifygen3 local stop` | |
| 18:37:29Z | `aws amplifygen3 migration list -e production` | Checked the production backend |

The code change landed as commit `7cb1ef0` ("Replace Clerk with Amplify Gen 3 backend auth"). It added `@aws-amplifygen3/auth-js` in `src/lib/auth.ts`, the backend client in `src/lib/backend.ts`, and the sign-in, sign-up and reset-password pages.

Production deploys since then use `aws amplifygen3 deploy --env production` (see `amplify-app.log`).
