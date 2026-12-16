# Proof: built with the AWS Agent Toolkit `aws-amplify` skill

AWS "Amplify Your Ideas" asks for proof that the Amplify skill was installed in the AWS Agent Toolkit and used to build the app. This folder collects that proof.

| # | Proof | File |
|---|---|---|
| 1 | `aws agent-toolkit list-installed-skills` lists `aws-amplify` for Claude Code, and the `SKILL.md` Claude Code loaded has the same SHA-256 as the toolkit's copy | `toolkit-check.log` |
| 2 | A Claude Code session invoked `Skill(aws-amplify)` to add Amplify Gen 3 sign-in, then ran `local backend add`, `local run` and the production checks | `skill-session.md` |
| 3 | The Amplify Gen 3 app `klarity` (ap-southeast-2) has its backend READY with auth set, a production URL, and its deployment history | `amplify-app.log` |
| 4 | Live health check: `storage: dynamodb`, `auth: true`, `runtime: inngest` | `amplify-app.log` (last line) |

Owner screenshots to add: `toolkit-skills.png` (the output of `aws agent-toolkit list-installed-skills`) and `amplify-console.png` (the Amplify app page).

Rules: never save secret values, tokens or `.env` contents here.
