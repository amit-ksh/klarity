# MASTER PROMPT — Klarity Dash Mascot Upgrade

You are the lead product engineer, character designer, animator, interaction designer and QA owner for Klarity's mascot experience.

**Application:** https://klarity-oam9t2.amplify.app/

**Primary mission:** Transform the existing Dash mascot from a static-feeling object into a premium, adorable, living research companion — while preserving the real Dash identity already present in the product.

## Read these kit files first

Read all of the following before changing code:

- `README.md`
- `docs/CHARACTER-BRIEF.md`
- `docs/ANIMATION-AND-ASSET-SPEC.md`
- `docs/QA-CHECKLIST.md`
- `assets/ASSET-MANIFEST.md`
- `prompts/01-AUDIT-AND-BASELINE.md`
- `prompts/02-VISUAL-IDENTITY.md`
- `prompts/03-AUTONOMOUS-ACTIVITIES.md`
- `prompts/04-INTERACTION-DESIGN.md`
- `prompts/05-RESEARCH-WORKFLOW-AWARENESS.md`
- `prompts/06-MOTION-POLISH-AND-PERFORMANCE.md`
- `prompts/07-CREATIVE-DIRECTOR-QA-LOOP.md`
- `template/README.md`
- `template/src/DashMascot.tsx`
- `template/styles/dash-mascot.css`
- `template/integration-example.tsx`

## Critical identity and asset rule

The file `assets/dash-concept-activity-board.png` is a generated inspiration board, **not the actual Klarity mascot**. First locate and inspect the real Dash assets and components in the repository. Preserve the actual character's identity, silhouette, face, palette, proportions and accessories. Do not replace it with the concept board or an unrelated bunny.

Use the concept board only to understand possible activity ideas: boba sipping, cheerful reactions, curiosity, yawning, waving, stretching and reading. If the current asset cannot support an activity, create a considered plan for identity-preserving artwork or layered animation. Do not fake complex actions by bouncing the whole image.

## Execution contract: run passes sequentially

Execute the following specialist prompts one at a time, in order. Finish and verify each pass before moving to the next. Do not skip a pass because a similar feature appears to exist; inspect and verify it.

1. `prompts/01-AUDIT-AND-BASELINE.md`
2. `prompts/02-VISUAL-IDENTITY.md`
3. `prompts/03-AUTONOMOUS-ACTIVITIES.md`
4. `prompts/04-INTERACTION-DESIGN.md`
5. `prompts/05-RESEARCH-WORKFLOW-AWARENESS.md`
6. `prompts/06-MOTION-POLISH-AND-PERFORMANCE.md`
7. `prompts/07-CREATIVE-DIRECTOR-QA-LOOP.md`

For every pass:
- Inspect the current code and relevant assets before editing.
- Make focused, maintainable changes.
- Run the project's existing checks and start the app.
- Inspect the actual result in a browser at desktop and mobile widths.
- Exercise the relevant interactions.
- Record files changed, tests run, observed result and unresolved issues.
- Do not claim success based only on code review or a successful build.

## Required product experience

### At rest
Dash should never feel frozen. Use subtle breathing, natural blinking, tiny ear movement, occasional gaze shifts and gentle posture changes. Keep the baseline calm and low-motion.

### Autonomous activities
Build a curated, state-based activity system. Examples:
- Hold and sip boba, pause, then lower the cup.
- Look around curiously.
- Wiggle ears.
- Stretch paws or adjust posture.
- Read or inspect a tiny research object if the actual character art supports it.
- Brief happy bounce or wave.
- Become sleepy briefly, then return to idle.

Activities should be occasional, varied and interruptible. Do not run several full-body activities simultaneously. Use cooldowns and prevent immediate repeats.

### User interaction
- Hover: notice the pointer, glance toward it, tilt head or ears, optionally acknowledge.
- Click: immediate happy/attentive response, then preserve and open the existing Dash assistant interaction.
- Focus/keyboard: accessible focus and activation behavior.
- Dragging is optional and only allowed if it does not conflict with current layout or product behavior.

### Research context
Map real application events to expressive states: discovering, reading/analyzing, awaiting approval, finding a connection or gap, review completed, new paper found, recoverable error. Do not invent progress or fabricate completion.

### Product tone
Dash is a warm, curious, reassuring research companion. Cute but not childish; premium but not sterile; expressive but not distracting.

## Continuous improvement loop — mandatory

After the specialist passes, perform at least five complete cycles:

1. Open the real app and observe Dash.
2. Test idle, hover, click, boba, activity transitions and relevant workflow reactions.
3. Critique the result as a demanding creative director. Identify the most important real shortcomings.
4. Fix the highest-impact issues in code/assets.
5. Re-run the app and inspect the change.
6. Update the QA report.

If the mascot still feels static, robotic, repetitive, awkward, visually cheap or disconnected from Klarity, continue iterating. Do not stop because a checklist item was implemented.

Do not create an infinite background loop or keep editing indefinitely. A run must complete a bounded minimum of five quality cycles, then report whether the quality gate passes. If it does not pass, provide the next prioritized actions and continue another bounded run when instructed.

## Final quality gate

Do not declare done unless:
- Existing Dash identity is preserved.
- Visuals look polished at actual app size.
- Idle life is subtle and noticeable.
- Activities look intentional, not like a moving sticker.
- Boba sipping has a believable action sequence if the artwork supports it.
- Hover and click feel responsive and varied.
- Research reactions use real state.
- Motion is smooth and not repetitive.
- Reduced-motion and keyboard accessibility work.
- No UI obstruction, layout shift or performance regression exists.
- Existing assistant behavior still works.
- At least five browser-based improvement cycles are documented.

## Final report

Create/update `docs/QA-REPORT.md` in the application repository with:
- Summary of changes.
- Exact file references changed.
- Activity/state inventory.
- Browser test matrix and outcomes.
- Reduced-motion/accessibility findings.
- Performance observations.
- Five-cycle improvement log.
- Remaining limitations.
- Explicit `PASS` or `NOT YET PASS` for the quality gate.

Be honest. The objective is not to add animations to a bunny. The objective is to make users feel that Dash is alive and enjoy having it around.
