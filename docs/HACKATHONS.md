# Hackathon targets

Researched 2026-12-13. Pages not yet read are listed at the end of each section; confirm them before submitting.

| Hackathon | Deadline (UTC) | Hard requirement | Our angle |
|---|---|---|---|
| Merry Shipmas | **Dec 20, 07:59** | Public app link from day one; real outside users | Open build ("Your idea, your call") for PhD students |
| Fireworks Ultra-fast Buildathon | **Dec 21, 07:59** | Build with **Fireworks Nexus**; new project; demo video | Built via `nexus claude`; app runs on Fireworks models |
| Inngest 12 Days of Workflows | **Dec 23** | **One workflow using all 12 primitives**; public deploy + public repo | The research pipeline *is* the 12-primitive workflow |

---

## Merry Shipmas (NERDCONF) — merryshipmas.com

- **Dates:** Dec 12–19. Submit closes Dec 20 07:59 UTC. Judging Dec 21–23, results Dec 25.
- **Challenge:** pick one. We pick **"Your idea, your call"** (open build).
- **Optional power-ups:**
  - **Nebius:** run on open models via Nebius Token Factory. To switch, set `LLM_BASE_URL` to the Nebius endpoint.
  - **Shelled AI:** give feedback.
- **Scoring (100 points):**
  - 40 for distance moved from your starting point. Earlier code is allowed if you list it.
  - 20 for real outside users.
  - The other 40 points are not described on the page.
- **Rules:**
  - Solo or with one partner, 18+.
  - Level 1: the app is online at a public link on day one.
  - Level 2: give two notes, get two back, ship one change.
- **Prizes:** $10K across 19 winners, plus a Community Cup.
- **What we must do:**
  - [ ] Deploy to AWS early in M1 and register the link.
  - [ ] Declare the starting point (this scaffold) at submission.
  - [ ] Recruit real users who are not hackathon peers.
  - [ ] Ship one change from peer feedback.
- **Not read yet:** /rules, /terms.

## Fireworks Ultra-fast Buildathon — ultra-fast-buildathon.fireworks.ai

- **Dates:** Nexus access Dec 14 → build Dec 15–19 (Dec 17 is a rest day) → submit on HackerSquad by **Dec 21 07:59 UTC**.
- **Requirement:** build with **Fireworks Nexus**.
  - Nexus routes your coding agent (`nexus claude`, `nexus codex`, `nexus opencode`) to models.
  - Two model modes:
    - **Open only:** Fireworks open-weight models.
    - **Open + closed:** your own Claude or Codex subscription or keys.
  - Judges score how well the project uses Nexus.
- **Tracks (enter one):**
  - **Indie:** originality, ambition, works end to end.
  - **Startup:** execution, customers could use it tomorrow.
  - Up to $100K total.
  - Leaning **Startup**: the brief already has pricing and a target customer.
- **Submit:** a working project + a demo video. Teams up to 5, each registering with their Nexus email.
- **Optional booster:** daily challenges Dec 15–19 at 17:00 UTC. Post on LinkedIn or X before 23:00 UTC to unlock Ultra-fast (1,200+ tok/s).
- **What we must do:**
  - [ ] Register and pick the model mode. Get Nexus Pro (free for 7 days).
  - [ ] From Dec 14 (Nexus access day), write **all feature code through a Nexus session** (`nexus claude` in this repo). Initialise git on Dec 14 (not before) and keep commits small so the history shows the work.
  - [ ] App AI runs on Fireworks inference (`LLM_BASE_URL=https://api.fireworks.ai/inference/v1`). Name the model in the README and video.
  - [ ] Disclose that this scaffold and plan were created Dec 13, before build week.
  - [ ] Record the demo video.
- **⚠ Open question:** does a pre-kickoff scaffold violate "new project started during build week"? Check /rules. If in doubt, rebuild the scaffold on Dec 14; it only takes minutes from these docs.
- **Not read yet:** /prize, /what-to-submit (video length/format), /rules, /waiver, Nexus docs (docs.fireworks.ai/nexus).

## Inngest — 12 Days of [weird] Workflows build-a-thon

- **Dates:** lessons Dec 7–18. Submissions due **Dec 23**. Live finale on CodeTV Dec 29.
- **Requirement:** one workflow that uses **all twelve primitives**. Deploy it publicly and put the code in a public GitHub repo. Pitch "why is it weird, and why does it work?"
- **Prizes:** 1st $3K, 2nd–3rd $2K split, plus honorable mentions.
- **Primitive coverage:** see [ARCHITECTURE.md › Workflow](./ARCHITECTURE.md#4-the-research-workflow-all-12-inngest-primitives). Every primitive has a real product reason, not a token use.
- **"Weird" pitch angle:**
  - *"We built a peer-review committee out of durable functions."*
  - Every paper gets its own throttled, prioritised reviewer.
  - A batch clerk tallies the votes.
  - The workflow literally waits for the human PI to sign off.
  - Two ghost-writers compete in an A/B experiment.
  - A night-watchman sleeps and wakes daily to check for new papers.
- **What we must do:**
  - [ ] Inngest Cloud account; sync the AWS URL.
  - [ ] Screenshot the run traces, including the experiment/score views. These appear only in Cloud, not the Dev Server.
  - [ ] Public GitHub repo. Mention the inngest-js v4 API usage in the README.

---

## Stacking the three

The submissions can be one codebase and one deployment. Each needs its own emphasis:

| | Lead with |
|---|---|
| Merry Shipmas | Real users, distance moved, the live public link |
| Fireworks | Nexus-driven build story, Fireworks models, speed, "customers could use it tomorrow" |
| Inngest | The 12-primitive pipeline trace, the weird-but-working pitch |
