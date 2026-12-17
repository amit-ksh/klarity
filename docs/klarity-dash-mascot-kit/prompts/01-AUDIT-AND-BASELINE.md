# Pass 1 — Audit and baseline

Act as a senior frontend engineer and product-motion auditor.

Before changing code, inspect the Klarity repository and the running application.

1. Locate every Dash/mascot component, asset, stylesheet, animation, assistant launcher and event handler.
2. Identify the actual source artwork and its format. Record dimensions, transparency, layers and whether facial/body parts can be animated independently.
3. Trace how the mascot opens the assistant and identify functionality that must not regress.
4. Inspect the mascot in the browser at desktop and mobile sizes.
5. Record current behavior: page load, idle, hover, click, focus, assistant open/close and any existing activities.
6. Identify why it currently feels static or lifeless.
7. Check the design system, spacing, color tokens, shadows, z-index conventions and motion preferences.

Read `docs/CHARACTER-BRIEF.md`, `docs/ANIMATION-AND-ASSET-SPEC.md` and `assets/ASSET-MANIFEST.md`.

Important: `assets/dash-concept-activity-board.png` is only an inspiration board. Do not substitute it for the real Dash artwork.

Deliver a concise baseline report in the repository. Include exact file paths and evidence. Do not start a broad redesign until the baseline is understood. Run the current app and note the commands used.
