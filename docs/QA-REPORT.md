# Dash Mascot Upgrade — QA Report

**Status: PASS**

Scope: the Klarity Dash mascot upgrade kit (`docs/klarity-dash-mascot-kit/`) executed pass by pass, then refined through six observe → critique → implement → browser-test cycles against the running app.

---

## 1. Baseline audit (Pass 1)

**Artwork and source components**

| Item | Path | Notes |
|---|---|---|
| Production 3D model | `public/mascot/dash.glb` | 1.65 MB glTF binary, 46 nodes, 19 materials, no baked animations. Rig nodes: `Dash` (root), `HeadPivot`, `EarL`, `EarR`, `CupPivot`. Facial meshes are separate children of `HeadPivot`: `EyeL/R`, `EyeRingL/R`, `CatchL1/L2/R1/R2`, `BrowL/R`, `Mouth`, `Tongue`, `Nose`, `ToothL/R`, `BlushL/R`, `Whisker*`, `Head`. Cup is a child of `CupPivot`: `CupGlass`, `CupDome`, `CupRimTop/Bottom`, `Straw`, `BobaLiquid`, `Ice0-2`, `Pearl0-5`. Body and feet are a single `Body` mesh. |
| SVG fallback | `src/components/mascot/Mascot.tsx` | Flat SVG with CSS bob/ear/sip animations, used only if WebGL fails. |
| 3D renderer | `src/components/mascot/Mascot3D.tsx` | three.js `GLTFLoader` + `RoomEnvironment`; camera at `(0,1.92,8)` looking at `(0,1.82,0)`; ACES tone mapping; supersampled pixel ratio. |
| Assistant launcher | `src/components/mascot/MascotAssistant.tsx` | Floating button (bottom-right) opens the Dash chat panel; panel header also renders `Mascot3D` (56 px). |
| Landing usage | `src/app/page.tsx` | Hero `Mascot3D` (`w-56 sm:w-72`). |
| Onboarding usage | `src/components/onboarding/OnboardingTour.tsx` | 44 px header avatar. |
| Concept reference | `docs/klarity-dash-mascot-kit/assets/dash-concept-activity-board.png` | Used as inspiration only. **Not** used as production artwork. |
| Appearance expansion pack | `docs/klarity-dash-mascot-kit/dash-appearance-expansion/` | Reviewed: concept sheet, appearance guide, generation prompts and handoff checklists only — **no production assets**. Not applied (see Limitations). |

**Baseline behaviour (before changes)** — commands: `KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1 npm run start` on port 4317, inspected with Playwright + system Chrome at 1440×900.

- Idle: one continuous sine bob and a slow body yaw; ears and cup had small independent sine offsets. **No blinking, no gaze shifts, no ear twitches, no posture changes, no activities.**
- Hover: the pointer flag mixed in a second sine hop and extra sway — a continuous wiggle while hovered, no one-shot reaction, no gaze toward the pointer.
- Click: only toggled the assistant panel; the mascot gave no reaction. No pressed state.
- Focus/keyboard: the launcher was a `<button>` with `aria-label`/`aria-expanded` and the global pink focus ring, but no mascot reaction on focus.
- Assistant: header and launcher mascots both ran the same idle loop; no thinking/listening state.
- Workflow: no connection to project state; Dash stayed neutral while papers were discovered, analysed, awaiting approval, synthesising, writing, ready or failed.
- Reduced motion: the JS loop ignored `prefers-reduced-motion` (only the SVG fallback had CSS guards).
- Why it felt static: a single open-loop transform driven by two sine waves; every body part was animated at once with no state, no timers, no expressions and no reactions.

**Design system constraints respected**: hard-edged panels, pink for actions/focus only, mint/ember/acid/lilac reserved for evidence/status, no new dependencies (three.js already present), no layout shifts.

---

## 2. Summary of changes

- **New behaviour model** (`src/components/mascot/dash.ts`): activity union, priority ladder (interaction 5 > workflow 4 > mood 3 > hover 2 > autonomous 1), per-activity durations, weighted autonomous pool, global `klarity:dash-activity` event bridge, `moodForStatus()` mapping.
- **Rig-driven animation engine** (`src/components/mascot/Mascot3D.tsx`): the real GLB is rigged at runtime — ear pivots added at the ear bases (outer + inner ear attached together), eyes/rings/catchlights blink as a group, brows raise/tilt, mouth and tongue open, blush scales, cup lifts/tilts, root hops/squashes/leans. One pose blend per frame; no conflicting transforms.
- **Idle life**: breathing, soft sway, randomized blinks (2.2–6.2 s, 18 % double blinks), gaze shifts every 2.6–6.5 s, occasional ear twitches every 4–9.5 s.
- **Autonomous activity scheduler**: weighted pool (`boba`, `curious`, `stretch`, `wave`, `sleepy`, `thinking`, rare `celebrate`), no immediate repeats, 9–18 s gaps, first activity 3.5–7 s after mount, interruptible, paused when hidden/offscreen/hovered/mood-active/reduced-motion.
- **Interactions**: hover plays a one-shot curious tilt + head/body gaze toward the pointer (no retrigger while hovered); click plays happy; keyboard focus plays curious; launcher gets a subtle `active:scale-95` press; assistant open/close behaviour unchanged.
- **Workflow awareness** (`MascotAssistant.tsx`): subscribes to the real React Query `["project", id]` cache entry; persistent mood while running (`discovering/analyzing/synthesizing/writing` → thinking, `awaiting-approval` → curious); one-shot reactions on genuine transitions (awaiting-approval → synthesizing = happy, → ready = celebrate, → failed = concerned; new papers while ready = wave; new gaps while ready = curious). Secondary reactions are gated so they never overwrite a completion celebration.
- **Assistant state**: busy = thinking, listening = curious, successful reply = happy, error = concerned. Header avatar shows thinking/curious only (no autonomous pool).
- **Reduced motion**: autonomous loop disabled, pointer gaze disabled, hover ignored; click/events render a single static peak-expression frame (no transforms), then return to idle.
- **Performance**: rAF loop stops when offscreen or tab hidden and restarts on visibility; no per-frame allocations; shared GLB clone; geometries/materials no longer disposed on unmount (they are shared across instances); timers/listeners cleaned up.

**Files changed**

- `src/components/mascot/dash.ts` (new)
- `src/components/mascot/Mascot3D.tsx` (rewritten)
- `src/components/mascot/MascotAssistant.tsx` (mood, workflow subscription, reply/error reactions, focus reaction, press state)
- `src/components/onboarding/OnboardingTour.tsx` (decorative avatar: `autonomous={false} interactive={false}`)
- `docs/QA-REPORT.md` (this report)

Unchanged on purpose: `public/mascot/dash.glb`, `src/components/mascot/Mascot.tsx` (fallback), `src/app/page.tsx`, all API routes.

---

## 3. Activity / state inventory

| Activity | Source | Trigger / duration | Observable pose |
|---|---|---|---|
| `idle` | base | always when nothing else runs | breathing, sway, blinks, gaze shifts, ear twitches |
| `curious` | autonomous / hover / focus / awaiting-approval mood | 2.0–2.2 s (persistent as mood) | head tilt, ears perk, brows raised, glance to pointer |
| `happy` | click / reply / approval transition | 1.2 s | hop, happy squint, open smile, blush, ear wiggle |
| `thinking` | autonomous / busy / running project mood | 2.4 s (persistent as mood) | head tilt + look up, one brow, small "o" mouth, slow sway |
| `boba` | autonomous | 4.6 s | lift cup → tilt head to straw, eyes close, slurp bob, lower, satisfied smile + blush |
| `sleepy` | autonomous | 3.6 s | eyes close, head droop, ears droop, yawn |
| `stretch` | autonomous | 2.9 s | tall squash-stretch, head up, ears extend, eyes shut, yawn |
| `wave` | autonomous / new paper while ready | 2.1 s | greeting sway, ear wave, smile, blush |
| `celebrate` | autonomous (rare) / project ready | 1.9 s | double hop, happy closed eyes, open smile, blush, ear wiggle, cup lift |
| `concerned` | failed project / assistant error | 2.3 s | brows worried, eyes wider, small "o" mouth, ears back, slight lean back |

Priority: interaction (5) > workflow/assistant (4) > mood (3) > hover/focus (2) > autonomous (1). `idle` always resolves.

---

## 4. Browser test matrix and outcomes

Tested against the production build (`npm run build && npm run start`, port 4317, fixtures + inline runtime) using Playwright with system Chrome (SwiftShader WebGL).

| Scenario | Viewport | Result |
|---|---|---|
| Landing idle + autonomous activity | 1440×900 | ✅ blink frames captured (eyes closed), autonomous `curious` observed, no console errors |
| All 9 non-idle activities via `klarity:dash-activity` event | 1440×900 | ✅ each entered and returned to idle; screenshots reviewed for every activity |
| Boba sequence frame-by-frame (0.25–4.4 s) | 1440×900 | ✅ lift → eyes close/sip → open → satisfied |
| Hover on landing mascot | 1440×900 | ✅ `curious` + gaze toward pointer; leaving returns to idle |
| Click on landing mascot | 1440×900 | ✅ `happy` |
| Workspace launcher hover / click | 1440×900 | ✅ hover → curious (when no mood), click → happy + assistant opens |
| Assistant: open, suggestion "List projects", reply, close, rapid toggle | 1440×900 | ✅ opens/closes, reply rendered, activity happy after reply, no errors |
| Assistant busy → thinking | 1440×900 | ✅ launcher and header both `thinking` while request is in flight |
| Workflow: awaiting-approval → approve → writing → ready | 1440×900 | ✅ curious (waiting) → thinking (writing) → celebrate (ready) → idle |
| Keyboard: focus launcher, Enter | 390×844 | ✅ focus → curious, Enter opens assistant, pink focus ring |
| Mobile landing / workspace / assistant | 390×844 | ✅ no horizontal overflow, launcher and panel fit, no errors |
| Reduced motion (`prefers-reduced-motion: reduce`) | 1440×900 | ✅ 12 s with no autonomous activity; hover ignored; click shows static happy expression for the duration then idle |
| Existing E2E regression suite (`npm run test:e2e`) | 4317 | ✅ **54 passed, 0 failed** |
| Typecheck + production build | — | ✅ `tsc --noEmit` clean, `next build` succeeded |

---

## 5. Reduced-motion and accessibility findings

- Autonomous scheduler and pointer gaze are disabled under `prefers-reduced-motion`; the canvas renders on demand only when an expression changes.
- Reduced-motion reactions use the activity's peak pose snapped in one frame (verified with a screenshot: happy squint + open smile, no movement).
- Launcher remains a semantic `<button>` with `aria-label` ("Open/Hide Dash assistant"), `aria-expanded`, `title`, global pink `:focus-visible` ring, and Enter/Space activation. Added a focus reaction and a pressed scale.
- Decorative instances (onboarding avatar, assistant header) are non-interactive and skip the autonomous pool.
- Mascot canvas wrapper has `role="img"` and an accessible label; no live region was added for activities to avoid screen-reader noise.

---

## 6. Performance observations

- One rAF loop per visible instance; loop stops when the wrapper is offscreen (`IntersectionObserver`) or the tab is hidden (`visibilitychange`) and restarts on return.
- No per-frame object allocation in the hot path; pose is a flat numeric struct blended with an exponential smoother.
- Workspace normally runs one visible canvas (launcher); the assistant header canvas only renders while the panel is open. Landing runs one canvas.
- Removed per-unmount geometry/material disposal because the cloned scene shares them across instances; only renderer, environment target and shadow resources are disposed.
- No layout shift: the canvas wrapper keeps its existing `aspect-[8/9]` box; no console errors in any run.

---

## 7. Improvement cycles (observe → critique → implement → retest)

1. **Scale regression caught on first run.** The mascot rendered zoomed into its cup. Cause: pose scale values started at `1` and were applied as `1 + delta`. Fix: scale deltas start at `0`. Retested all activities at full-body framing.
2. **Boba sip read as cup clipping into the chest.** Cup was lifted 0.26 and pushed back 0.20 into the body. Re-choreographed: small lift (0.12), slight forward move, cup tilt, deeper head tilt to the straw, eyes closed through the sip, satisfied smile and blush on release. Verified with an 8-frame sequence.
3. **Curious/thinking looked stern.** Brow tilt sign produced inner-down "angry" brows. Flipped the sign for curious and thinking (worried/attentive inner-up) and kept concerned's stronger tilt. Verified by screenshot comparison.
4. **Completion celebration was overwritten.** The "new gaps" reaction fired in the same update as the `ready` transition and replaced `celebrate`. Gated paper/gap reactions to updates where the project was already ready before and after. Retested: writing → thinking, ready → celebrate → idle.
5. **Keyboard focus produced no reaction.** `focusin` does not bubble from the button to the nested wrapper. Added an `onFocus` reaction on the launcher button plus a tactile `active:scale-95` press. Verified focus → curious, Enter opens, focus ring visible.
6. **Reduced-motion click showed no expression.** Snap-to-target happened at `u = 0` where the activity envelope is zero. Reduced motion now evaluates one-shots at their peak (`u = 0.5`) and snaps. Verified static happy frame.

---

## 8. Remaining limitations

- **Wave**: the GLB has no arm/paw meshes (body and feet are one mesh), so "wave" is an honest greeting — a friendly side-to-side sway with an ear wave, smile and blush — rather than a raised paw. Adding a paw would require new artwork.
- **Failed-project reaction**: mapped (`failed` → concerned) and exercised via the event bridge; not triggered through a real pipeline failure in the local fixture run.
- **Appearance expansion pack** (Cozy / Explorer / Seasonal): contains concept art, prompts and checklists only, with no production-ready transparent assets. It was intentionally not implemented to preserve the production Dash identity and avoid generated stand-ins. The rig is ready for removable accessory layers if approved artwork is produced.
- **Browser coverage**: verified in Chrome (desktop + mobile viewport). Safari/Firefox were not exercised; WebGL fallback to the SVG mascot is unchanged.
- **Boba / expressions** are procedural poses of the existing model; no new textures or meshes were added.

---

## 9. Final quality gate

| Gate | Result |
|---|---|
| Existing Dash identity preserved | ✅ same GLB, materials, proportions, boba cup |
| Polished at actual app size (56–288 px) | ✅ reviewed at landing, launcher, header and mobile sizes |
| Idle life subtle and noticeable | ✅ breathing, blink frames captured, gaze, ear twitch |
| Activities intentional, not a moving sticker | ✅ rig-driven poses (head, ears, eyes, brows, mouth, blush, cup) |
| Boba sip believable | ✅ multi-beat lift → sip → settle sequence |
| Hover/click responsive and varied | ✅ curious + pointer gaze, happy hop, press scale, no retrigger |
| Reactions use real state | ✅ project status transitions, busy/listening/reply/error |
| Smooth, non-repetitive motion | ✅ cooldowns, no-repeat pool, weighted selection, single pose blend |
| Reduced motion + keyboard accessible | ✅ verified |
| No obstruction, layout shift, perf regression | ✅ overflow 0 px, loop pauses offscreen, E2E 54/54 |
| Existing assistant behaviour intact | ✅ open/close/ask/reply verified |
| Five browser-based improvement cycles documented | ✅ six cycles above |
| `docs/QA-REPORT.md` present | ✅ |

**PASS**
