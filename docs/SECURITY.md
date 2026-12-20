# Analytics & security

## PostHog (opt-in)

Set `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST`. With no key, analytics is a no-op.

- Privacy-first: no autocapture, no session recording, anonymous profiles (`identified_only`), explicit events only.
- Events: `project_created`, `project_deleted`, `library_approved`, `note_added`, `review_rated`, `review_copied`, `monitor_checked`, `workspace_tab_viewed`, `manuscript_requested`.
- Exceptions from the route and global error boundaries are captured with `captureException`.
- Never send research questions, titles, notes or other PII as event properties.

## Security

- Security headers + CSP: HSTS, frame deny, `nosniff`, referrer policy, permissions policy, COOP, PostHog-only `script-src`/`connect-src`.
- Same-origin guard on every mutating API route (cross-site POST/DELETE → 403).
- Per-IP burst rate limits on project/note/approve/rate/monitor routes, plus the durable daily/active project quotas.
- Zod validation on all API input and LLM output; secrets stay server-side.
- CI: critical `npm audit` blocks, high-severity findings are reported; Gitleaks secret scan; dependency review; typecheck/build/E2E.

Known advisory: Inngest bundles Zod 3.x, which has a high-severity DoS advisory. There is no patched 3.x; CI reports it without blocking. Revisit when Inngest ships a Zod 4 build.
