# Compliance readiness

Klarity is **not** SOC 2 certified and **not** HIPAA compliant, and must not be described as either. This page says what is in place, what is missing and who has to act. It is an engineering self-assessment, not legal advice or an audit.

Last reviewed: 23 December 2026.

## In short

| Framework | Where we are | What stands in the way |
|---|---|---|
| SOC 2 (security, availability, confidentiality) | Many technical controls exist | Written policies, evidence collected over months, an independent auditor |
| HIPAA | Not suitable for patient data | No agreements with the services that would receive it. The app asks people not to upload it |
| GDPR and similar privacy laws | Download, deletion and data minimisation work | Privacy policy, processing agreements, a named contact |

## Outside services and what they receive

| Service | For | Receives |
|---|---|---|
| AWS (Amplify, DynamoDB; optional S3, SES) | Hosting, sign-in, storage, email | Everything stored in Klarity |
| Fireworks AI (or the endpoint in `LLM_BASE_URL`) | AI model | Research questions, abstracts, text of uploaded PDFs, notes, drafts, questions to Dash |
| Inngest | Background jobs | Ids, and the results of each step: project title and question, found papers, themes, gaps and draft text |
| Paddle | Payments, as merchant of record | Name, email, account id, payment details |
| PostHog (optional) | Anonymous usage counts | Event names and page addresses with tokens removed. No names, no research text |
| OpenAlex, arXiv, Semantic Scholar | Paper search | The research question or search words |
| PubChem | Compound lookup | Compound names |
| Zotero, Mendeley (only if someone connects them) | Reference sync | References in the linked collection |

Add a row here **before** a new service goes live.

## SOC 2 common criteria

| Area | In place | Missing |
|---|---|---|
| CC1–CC2 Organisation, communication | `SECURITY.md`, this page, public issues for changes | Security owner, staff policies, onboarding and offboarding |
| CC3 Risk assessment | Security epic #26, with severity per finding | A yearly review with a written result |
| CC4 Monitoring of controls | Security, accessibility and unit suites in CI | Regular access reviews, evidence store |
| CC5–CC6 Access control | Roles checked on the server for every project route, confirmed email, single-use invites, expiring share links, encrypted third-party credentials, encryption in transit and at rest | Two-step sign-in for people and for every admin account (AWS, GitHub, Paddle, Inngest). Least-privilege AWS role instead of the default one |
| CC7 Operations, incidents | Audit trail kept for a year, server logs, CodeQL, dependency and secret scans | Alerts on errors and unusual use, an incident plan that has been rehearsed |
| CC8 Change management | Pull requests with automatic checks | Branch protection on `main` with required checks and review |
| CC9 Vendors | The list above | A processing agreement and yearly check per vendor |
| Availability | Managed services that scale by themselves, usage limits, safe retries | Point-in-time recovery for the table, a tested restore, uptime target |
| Confidentiality, privacy | Data download and deletion, limited share links, log and usage rows that expire | Published privacy policy and retention schedule |

## HIPAA

Storing health information that identifies a person needs a business associate agreement with every service that receives it, and safeguards on our side.

- AWS offers an agreement and [lists](https://aws.amazon.com/compliance/hipaa-eligible-services-reference/) DynamoDB, S3, SES, Lambda, CloudFront and "AWS Amplify Console" as eligible (list of 14 December 2026). Confirm with AWS that this covers Amplify Gen 3 and its sign-in.
- The AI provider, Inngest and PostHog would each need an agreement, or must not receive such data.
- Still to build: automatic sign-out, two-step sign-in, an audit entry for every *read* of health data, and separate storage for it.

Until then the rule is: **no identifiable patient data in Klarity.** The upload forms say so. De-identified data can be used if the researcher's institution agrees that it is de-identified.

## Next steps

| # | What | Who |
|---|---|---|
| 1 | Publish a privacy policy and terms, with a contact address (Paddle asks for these too) | Owner |
| 2 | Turn on two-step sign-in for AWS, GitHub, Paddle, Inngest and Fireworks | Owner |
| 3 | Protect `main`: required checks, one review, no force pushes. Turn on Dependabot alerts, secret scanning and private vulnerability reporting | Owner |
| 4 | Turn on point-in-time recovery and TTL for the table, then practise one restore | Owner |
| 5 | Accept the data processing terms of AWS, Fireworks, Inngest, Paddle and PostHog, and check how long each keeps data | Owner |
| 6 | Replace the default AWS role with the policy in `infra/iam` | Owner and engineering |
| 7 | Alerts for error rate, AI spending and failed background jobs | Engineering |
| 8 | Two-step sign-in for Klarity accounts | Engineering |
| 9 | Independent penetration test before the first institutional customer | Owner |
| 10 | Decide whether SOC 2 is worth it. A readiness tool and an auditor come after steps 1–8 | Owner |
