# Klarity Dash Mascot Upgrade Kit

A practical, sequential agent kit for making Dash feel like a premium, living research companion.

**Product reference:** https://klarity-oam9t2.amplify.app/

The live Klarity landing page describes Dash as its boba-sipping research bunny and positions Dash as the companion that can operate the research workspace. Preserve that identity and the actual mascot artwork already in the repository.

## Important asset note

`assets/dash-concept-activity-board.png` is a newly generated **visual exploration / activity reference board**, not a verified copy of Klarity's current Dash artwork. It depicts a generic plush bunny concept. It is included to communicate possible activities and visual quality, not to replace the existing character.

The agent must:
1. Find the real Dash artwork and source components in the application.
2. Preserve the existing character's recognizable silhouette, face, colors, accessories and proportions.
3. Use the concept board only as inspiration for activity variety.
4. Never silently swap the production mascot for the concept bunny.
5. If the actual artwork cannot support a requested action, report the limitation and propose an identity-preserving solution.

## Quick start

1. Unzip this folder.
2. Open your Klarity repository in your coding agent.
3. Give the agent `prompts/00-MASTER-SEQUENTIAL-RUNNER.md`.
4. Tell it to read every referenced file in this kit before editing.
5. Let it execute the specialist passes in order. Do not run multiple agents against the same mascot files simultaneously.
6. Review the final `docs/QA-REPORT.md` and test the app in a real browser.

## Package map

```text
klarity-dash-mascot-kit/
├── README.md
├── prompts/
│   ├── 00-MASTER-SEQUENTIAL-RUNNER.md
│   ├── 01-AUDIT-AND-BASELINE.md
│   ├── 02-VISUAL-IDENTITY.md
│   ├── 03-AUTONOMOUS-ACTIVITIES.md
│   ├── 04-INTERACTION-DESIGN.md
│   ├── 05-RESEARCH-WORKFLOW-AWARENESS.md
│   ├── 06-MOTION-POLISH-AND-PERFORMANCE.md
│   └── 07-CREATIVE-DIRECTOR-QA-LOOP.md
├── assets/
│   ├── dash-concept-activity-board.png
│   └── ASSET-MANIFEST.md
├── template/
│   ├── README.md
│   ├── src/DashMascot.tsx
│   ├── styles/dash-mascot.css
│   └── integration-example.tsx
└── docs/
    ├── CHARACTER-BRIEF.md
    ├── ANIMATION-AND-ASSET-SPEC.md
    └── QA-CHECKLIST.md
```

## Ground rules

- Preserve Klarity's existing design system and current mascot identity.
- Audit before editing. Do not assume the app uses a particular framework or animation library.
- The React template is an optional reference implementation, not permission to introduce a new dependency or rewrite the app.
- Prefer the current mascot's native format (SVG layers, existing images, Lottie, Rive, CSS, canvas, etc.) if it already exists and is maintainable.
- Avoid making every idle action random. Use a curated activity scheduler with cooldowns, interruption rules and reduced-motion support.
- Never show false research progress. Workflow reactions must map to real app state/events.
- The browser is the source of truth. A passing build is not proof that the mascot feels good.
- Do not claim an activity works unless it has been exercised in the running app.

## Definition of done

Dash is visually recognizable, premium, subtly alive at rest, expressive on hover/click, capable of varied autonomous activities such as sipping boba, and context-aware during real research workflows. It remains unobtrusive, accessible and performant. The agent must complete at least five real observe → critique → implement → browser-test cycles unless a genuine blocker prevents it.
