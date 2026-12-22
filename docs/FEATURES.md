# Feature notes

- **Verify** on any atomic claim (Library) or evidence link (Evidence) opens a source sheet with the exact excerpt and an **Open source** link. In the review, click a numeric citation **`[n]`** or use the **Sources** panel.
- **Explore** searches OpenAlex, arXiv and Semantic Scholar from inside a project and adds selected papers straight to the library (`POST /api/projects/[id]/explore`); new papers are analysed automatically, and you can re-run synthesis after ingesting.
- **Full-text PDFs** (Library, up to 5 MB) are extracted page by page and the paper is re-analysed; claims carry page numbers.
- **Data** analyses data pasted straight into the platform or an uploaded CSV (up to 5 MB) — CSV, tab-separated (Excel / Google Sheets), semicolon-separated or Markdown tables — into descriptive statistics, correlations and group tests.
- **Figures** are created from plain language or pasted data (`POST /api/projects/[id]/figures/generate`): describe a diagram, molecule or reaction, or paste numbers/rows for charts and tables, and AI builds the figure. Compound names are looked up on PubChem; pasted chart/table values are kept exactly as given. Images can still be uploaded.
- **Paper** drafts a complete manuscript from review, evidence graph, gaps, memory and dataset; references are appended automatically.
- **Team** adds people to a project as viewer, commenter or editor through single-use invite links. Papers can be assigned to a member (Library). In Screen, each reviewer decides for themselves; disagreements are flagged until an editor or the owner settles them.
- **History** (Review and Paper) lists who changed a draft and when. Compare a version with the current draft, name it, or restore it. Regenerating or restoring never loses the previous text.
- **Comments** have replies, can be resolved and reopened, and say when the quoted text has changed. The Team tab lists recent edits and comments.
- **Share** creates read-only public links (`/share/<token>`); notes, memory, screening trail, pipeline log, insights and account ids are never exposed. Comments live in the Share tab.
- **Integrity** checks every reference against OpenAlex (retraction/parody by DOI or title) and runs local flags (missing DOI, preprint, duplicates); results are cached per paper.
- **Pre-submission checks** (Paper) run live checks on references, metadata, duplicates, screening, citations, sections, figure captions and dataset alongside the manual checklist.
- **Admin console** — the operations app lives in its own repo, [amit-ksh/klarity-admin](https://github.com/amit-ksh/klarity-admin), deployed as a separate Amplify Gen 3 app that shares the same DynamoDB table. It covers projects, Paddle subscriptions, feedback triage and PostHog analytics behind a password-gated session.
- **Dash** — the 3D mascot is a rig-driven behaviour engine over the production GLB: idle blinks, gaze and ear twitches, autonomous activities (including a boba sip), hover/click/focus reactions, and workflow-aware moods that follow the real project status. See [docs/QA-REPORT.md](docs/QA-REPORT.md).
- **Demo assets** live in `public/demo/`: `klarity-deck.html` (presentation deck) and `klarity-demo-playbook.html` (demo playbook). Served at `/demo/klarity-deck.html` and `/demo/klarity-demo-playbook.html`.
