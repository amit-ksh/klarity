# Analytics & security

## PostHog (opt-in)

Set `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST`. With no key, analytics is a no-op.

- Privacy-first: no autocapture, no session recording, anonymous profiles (`identified_only`), explicit events only.
- Events: `project_created`, `project_deleted`, `library_approved`, `note_added`, `review_rated`, `review_copied`, `monitor_checked`, `workspace_tab_viewed`, `manuscript_requested`.
- Exceptions from the route and global error boundaries are captured with `captureException`.
- Never send research questions, titles, notes or other PII as event properties.

## How Klarity is protected

Found a problem? See [SECURITY.md](../SECURITY.md). What is still missing is in [COMPLIANCE.md](COMPLIANCE.md).

| Risk | Protection | Where |
|---|---|---|
| Reading or changing someone else's project | Membership and role checked on the server for every request; outsiders get 404 | `src/lib/access.ts` |
| Resetting limits by deleting things | Use is counted per account in a record that nothing else touches | `src/lib/usage.ts`, `limits.ts` |
| Running up the AI bill | Daily allowance per account, whatever the address or server | `src/lib/ai-allowance.ts` |
| Getting paid features for free | Plan checked when a feature runs, not only in the interface; only Klarity Pro prices count | `src/lib/billing.ts` |
| Scripts in uploads or text | Type read from the file, sandbox policy on every API response, escaped output, only web links | `next.config.ts`, `image-type.ts`, `schemas.ts` |
| Requests from other sites | Origin check on every changing request | `src/lib/security.ts` |
| Leaking through share links | Only what the page shows, end date, daily limit for guests | `src/lib/share.ts` |
| Redirects to other sites | The real destination is checked | `src/lib/redirect.ts` |
| Forged payment events | Paddle signature | `api/billing/webhook` |
| Stolen database rows | Zotero and Mendeley credentials are encrypted and tied to their owner | `src/lib/secrets.ts` |
| Not knowing what happened | Audit trail for a year, copied to the server log | `src/lib/audit.ts` |
| Vulnerable packages, leaked keys | Audit, signatures, CodeQL, Dependabot, secret scan | `.github` |

`npm run test:e2e:security` tries most of these against a running copy; unit tests and the billing suite cover the rest.

## Known and accepted for now

- **Inline scripts are allowed on pages.** Removing that needs a fresh key in every response, which would stop the public pages from being cached. Output is escaped and uploads are sandboxed, so this is a second line of defence. Revisit before institutional customers.
- **The session cookie can be read by scripts on the page.** The sign-in library sets it from the browser. This makes the point above matter more.
- **Inngest bundles zod 3**, which has a high-severity advisory about slow input. There is no patched version 3. CI reports it. Revisit when Inngest moves to zod 4.
- **Limits per address are only a first hurdle.** Addresses can be made up, so everything that matters is limited in the database.
