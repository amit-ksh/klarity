# AWS "Amplify Your Ideas": Klarity submission kit

Hackathon: https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas
Due: **January 15, 2027, 11:59 PM PST**. Join the hackathon first, then create the project post.

---

## Title

```
Klarity: from research question to cited literature review
```

## Description (the field allows 512 characters)

```
An AI research workspace for PhD students. Ask one question; Klarity finds the papers, reads each one, waits for your approval, then writes a literature review where every citation opens the exact sentence it came from. Runs on AWS Amplify Gen 3 with DynamoDB.
```

## Cover image

`docs/submission/klarity-cover.png` (1200 × 675, 0.3 MB)

## Tags (5 maximum)

`commercial-potential` · `aws-amplify` · `amazon-dynamodb` · `generative-ai` · `education`

`commercial-potential` is the required category tag. Klarity has a real Free / Pro ($15 a month) / Lab model with working Paddle checkout. The alternative is `workplace-efficiency`.

## GitHub or GitLab repository

```
https://github.com/amit-ksh/klarity
```

## Endpoint or live demo

```
https://klarity-oam9t2.amplify.app
```

## Demo video (must be under 3 minutes)

The file is `public/demo/klarity-demo.mp4` (70 s, narrated). It is also playing live at https://klarity-oam9t2.amplify.app/#demo. Upload it to YouTube (Unlisted is fine) and paste the link into the body.

---

## Body (paste with the Markdown toggle on; about 900 words)

```markdown
# Klarity

**Klarity** turns one research question into a literature review you can trust. It finds the papers, reads each one, waits for you to approve the reading list, then writes a review where every citation opens the exact sentence it came from. It runs on **AWS Amplify Gen 3** with **Amazon DynamoDB**.

- ▶️ **Demo video:** <YOUTUBE LINK>
- 🌐 **Live app:** https://klarity-oam9t2.amplify.app
- 💻 **Code:** https://github.com/amit-ksh/klarity

## The problem

Meet Priya, a second-year PhD student. Her supervisor wants a literature review on microplastics and neuroinflammation by Friday. She has 40 browser tabs, a Zotero folder of PDFs she hasn't read, and a chatbot that happily invents citations.

The hard part of a review isn't the writing. It's knowing which papers agree, which contradict each other, and where the gaps are, and being able to prove every sentence. General AI tools give a fluent paragraph with no trail back to the source. For a thesis, an untraceable claim is worse than no claim.

## What Klarity does

1. **Ask.** Type one research question.
2. **Discover.** Klarity searches OpenAlex, with arXiv as a fallback, and builds a library. The most-cited papers are pinned.
3. **Read.** Every paper gets its own AI reviewer that extracts the objective, method, findings, limitations and atomic claims. Pinned papers are read first.
4. **Approve.** The workflow stops and waits for the student to curate the library. Nothing gets written until a human signs off.
5. **Synthesize.** Klarity builds an evidence graph (supports, contradicts, mixed), finds research gaps, and writes the review. Two review styles, thematic and debate, run as an A/B experiment, and the student's rating decides which one wins.
6. **Verify.** Click any `[n]` citation and a source sheet shows the claim, the paper and the exact excerpt. Upload the PDF and the claim gets a page number.
7. **Keep going.** Draft a full manuscript, analyse a CSV dataset, screen papers PRISMA-style, check every reference for retractions, and share a read-only link for supervisor comments. A monitor keeps checking for new papers in the field after the review is done.

## How I built it on AWS

Klarity is one Next.js 16 app on **AWS Amplify Gen 3**, configured from a single `amplify.jsonc`:

- **Amplify Hosting** runs the Next.js server through `@aws-amplifygen3/adapter-nextjs`. Every deploy is one command, `aws amplifygen3 deploy --env production`, and every deploy gets its own immutable URL, which makes rollback trivial.
- **Amplify Gen 3 backend auth** provides email and password sign-up, verification and password reset. Every project is owned by the signed-in user, and every API route checks ownership.
- **Amazon DynamoDB** stores the research data in a single table. Each paper, insight, note and log line is its own small item, so parallel workflow steps never overwrite each other.
- **Amplify environment variables and secrets** (`var upload`, `var set --secret`) hold the model and workflow keys. They never reach the browser.
- **Inngest Cloud** runs the durable research workflow. Inngest calls back into the Amplify-hosted app once per step, so a long review becomes a chain of short requests.
- AI runs on Fireworks (DeepSeek) through an OpenAI-compatible client. Every model output is validated with Zod, and a deterministic fallback keeps the app working if the model is down.

I built it with **Claude Code** and the **AWS Agent Toolkit's `aws-amplify` skill**. The skill handled the Gen 3 setup: adding the backend and auth to `amplify.jsonc`, running the local stack, and deploying. The proof is in [`docs/proof/`](https://github.com/amit-ksh/klarity/tree/main/docs/proof).

## The "aha" moment

**The workflow doesn't have to live inside the request.** I expected a 12-paper review to blow past any server timeout. Instead, each step (discover, analyse one paper, build the graph, write the review) is its own short request that Amplify serves and Inngest retries on its own. A failed model call retries one paper, not the whole review, and the student can close the tab while it runs.

The second one: **the answer has to be checkable.** Once every citation opened the exact source sentence, the product went from "a nice summary" to something a PhD student could put in a thesis.

## A tip

Add a `/api/health` route that reports what the server actually sees: storage, model, auth and runtime. On Amplify, check it after every deploy. It told me in one request whether my environment variables had reached the runtime, which saved hours of guessing.

## What I learned / would do differently

- **Check framework support first.** My first attempt used classic Amplify Hosting, which supports Next.js 12–15. Next 16 built and served pages, but the server never received its environment variables. Moving to **Amplify Gen 3** fixed it, because the runtime receives its variables directly.
- **Read the limits of every service.** Inngest Cloud caps event batches at 5, and one paper that exhausted its retries could stall the progress counter. Both are now handled, and an end-to-end test runs against the deployed URL.
- **Next time:** I'd use **Amazon Bedrock** through `aws amplifygen3 integration connect bedrock` so the model runs inside the same AWS account with no extra API key, and Amplify's managed Postgres for the relational parts like comments and sharing.

## What it costs to run

- **AWS Amplify Gen 3:** the free Basic plan covers hosting and the auth backend. This month's backend usage is under one BCU-hour.
- **Amazon DynamoDB:** on-demand and well inside the free tier at this scale.
- **Model inference:** a few cents per full review on Fireworks.
- **Inngest:** the free tier covers it.
- **Paddle:** no monthly fee; it takes a cut only on paid upgrades.

Klarity is my answer to "I have 40 tabs and a deadline": go from a question to a review you can defend, line by line.
```

---

## Requirement checklist

| Requirement | Status |
|---|---|
| Amplify skill installed in the AWS Agent Toolkit and used to build the app | ✅ `docs/proof/`. Owner to add 2 screenshots (see `docs/proof/README.md`) |
| Deployed on AWS Amplify, free tier | ✅ Gen 3, Basic plan |
| Live app at a public URL during judging | ✅ https://klarity-oam9t2.amplify.app |
| GitHub repo with app code and a README | ✅ public; README updated |
| Demo video under 3 minutes | ⚠ the 70 s file exists; upload it to YouTube |
| Article of 500+ words with every required section | ✅ the body above |
| One category tag | ✅ `commercial-potential` |
| Original work, not published before | ⚠ check the Rules tab: Klarity is also an Inngest / Merry Shipmas / Fireworks entry |
