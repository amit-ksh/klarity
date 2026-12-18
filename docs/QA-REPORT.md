# Dash Mascot Redesign — QA Report

**Status: PASS**

Scope: a from-scratch redesign of Dash following the activity board and appearance concept sheet in `docs/klarity-dash-mascot-kit/`. The kit's seven passes were applied to the new model, then refined through nine observe → critique → fix → browser-retest cycles against the running app. This replaces the previous report, which covered the earlier sphere-based Dash.

---

## 1. Baseline (Pass 1)

**What Dash was before this redesign**

| Item | Finding |
|---|---|
| Model | `public/mascot/dash.glb`, 47 nodes. White sphere stack with oversized starey eyes, small lavender-lined ears, whiskers, brows and a purple drink. Body and feet were one mesh with **no arms**. |
| Expressions | Eyes could only squash vertically, and the only "closed eye" was a flattened sphere. |
| Activities | Rig-driven head, ears, eyes and cup. "Wave" was a body sway because there were no paws. Boba was a cup lift with closed eyes. |
| Compared with the boards | Far off-brief: no plush warmth, no pink ears, no scarf, no paws, no milk-tea boba, no book. Flat lighting with hard disc blush. |

**Why it felt cheap.** The look didn't match the concept, arm-based actions weren't possible, eyes couldn't close into `^^` or `‿`, and the props didn't match.

**Kept as-is.** The behaviour architecture was sound and is reused: one priority ladder, the `klarity:dash-activity` event bridge, React Query workflow moods and the assistant launcher. Commands used for every test: `npm run build`, then `KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1 npm run start` (port 4317), driven with Playwright and system Chrome.

---

## 2. Visual identity (Pass 2): new model

New Dash is built in Blender from primitives by `scripts/mascot/build_dash.py`. The source stays editable and the export is reproducible.

- **Proportions:** chibi. A big rounded head with full cheeks, a pear-shaped seated body, a fluffy tail and round feet with pink pads and toe beans.
- **Ears:** tall leaf-shaped, with a flush pink inner shell. They pivot from the base.
- **Face:**
  - glossy dark eyes with a warm brown lower iris and two catchlights (same side on both eyes, as on the boards)
  - closed-eye shapes `^^` (happy) and `‿` (resting/content)
  - small pink nose and cat `w` mouth, plus an open mouth with a tongue
  - soft gradient blush decals instead of hard discs
- **Outfit and props:**
  - lavender neckerchief with a side knot (the Klarity lilac family)
  - clear boba cup with milk tea, dark pearls against the front wall and a black straw
  - lavender-blue open book with text lines, hidden until Dash reads
- **Materials in three.js:**
  - plush fur uses `MeshPhysicalMaterial` sheen
  - clear-coated eyes, catchlights that are always bright, and a transparent glass cup
  - warm key light, lilac fill and pink rim light
  - soft gradient contact shadow
- **SVG fallback** (`Mascot.tsx`, shown only without WebGL) restyled to the same identity: pink ears, glossy eyes, cat mouth, scarf, milk-tea boba. Verified with WebGL disabled.

**Rig contract** (node names used by the engine): `Dash`, `HeadPivot`, `Face`, `EarPivotL/R`, `EyeL/R`, `EyeHappyL/R`, `EyeRestL/R`, `MouthW`, `MouthOpen`, `BlushL/R`, `ArmPivotL/R`, `CupPivot`, `BookPivot`, `Scarf`.

---

## 3. Activities, interaction and workflow (Passes 3–5)

| Activity | Trigger | What Dash does |
|---|---|---|
| `idle` | default | breathing, soft sway, irregular blinks (20% double), eye-led gaze shifts, ear twitches, slight cup sway |
| `boba` | autonomous | lift cup → straw to mouth, head dips, `‿` eyes, cheeks warm, slurp bob → lower → `^^` happy "ahh" |
| `reading` | autonomous; **persistent while a project is discovering/analyzing/synthesizing/writing** | sets the boba down beside the feet → opens a book → eyes scan the lines → (one-shot) closes it and picks the cup back up |
| `curious` | hover, keyboard focus, autonomous; persistent while **awaiting approval** | leans in, head tilt, one ear flops, wide eyes, still holding the cup |
| `thinking` | assistant busy, autonomous | paw to chin, eyes up to the side, head tilt |
| `wave` | autonomous, every 3rd click, new paper while ready | right paw raised and waving, open smile, blush |
| `happy` | click/tap, assistant reply, library approved | hop with squash, `^^`, open mouth, paw lift, ear wiggle |
| `stretch` | autonomous | puts the cup down → both arms out wide, body tall, `‿` eyes, yawn → picks the cup up |
| `sleepy` | autonomous | `‿` eyes, head droops, ears flop, paw to mouth for a yawn |
| `celebrate` | **project becomes ready**, rare autonomous | double hop, paw cheer, `^^`, big smile, ear wiggle |
| `concerned` | **project failed**, assistant error | ears fold back and droop, paws hug the cup to the chest, small "o" mouth, eyes down, cheeks fade |

**Rules**

- **One pose blend per frame.** Every channel (root, head, ears, arms, eyes, gaze, mouth, blush, cup, book) is eased toward a single target, so nothing fights over a transform.
- **Priority:** interaction 5 > workflow 4 > mood 3 > hover 2 > autonomous 1.
- **Scheduling:**
  - autonomous gaps of 8–16 s, weighted, never repeating back to back
  - paused while hovered, when a mood is active, offscreen, the tab is hidden, or reduced motion is on
  - hover has a 1.5 s cooldown and holds the pose while the pointer rests on Dash, without replaying
- **Arms follow the props.** Held paws aim at the cup sides or book edges, so a lifted cup carries the paws with it. Free poses (wave, cheer, stretch, chin, yawn) blend from that hold.
- **Interruptions resolve cleanly.** For example, a stretch dispatched mid-read puts the book away and continues.
- **Workflow moods come only from real state** (the React Query `["project", id]` bundle). Approving now reacts on any awaiting-approval → running transition, not only → `synthesizing`.

---

## 4. Browser test matrix

`npm run test:e2e:dash` (new, `scripts/mascot/qa-dash.mjs`) on the **production build**: **23/23 passed**.

| Check | Result |
|---|---|
| analyzing → `reading` mood (launcher) | ✅ |
| analyzing → awaiting-approval → `curious` | ✅ |
| Approve via the workspace button → `happy` → `reading` | ✅ |
| writing → ready → `celebrate` → `idle` | ✅ |
| analyzing → failed → `concerned`; failure UI still visible | ✅ |
| Hover → `curious`; click → `happy`; assistant opens | ✅ |
| Assistant reply renders; header avatar reacts; close works | ✅ |
| Keyboard focus + Enter opens the assistant | ✅ |
| Rapid open/close toggles; no console errors | ✅ |
| Boba sequence returns to idle | ✅ |
| Mobile 390×844: tap reacts, assistant opens, 0 px horizontal overflow | ✅ |
| Reduced motion: no autonomous activity in 12 s, hover ignored, click shows a static `^^` expression | ✅ |

Workflow statuses: the inline fixture runtime finishes pipeline steps inside the API call, so the client never sees the intermediate statuses. The harness rewrites only the `status` field of the real project bundle through request routing. Every mood is still driven by the app's own polling code.

Frame-by-frame visual review used Playwright's fake clock to step the animation deterministically, because software WebGL takes seconds per screenshot. Every activity was inspected at its entry, peak and exit, at hero size (288 px), launcher size (80 px), panel-header size (56 px) and on mobile.

Regression: `tsc --noEmit` clean, `next build` succeeded, `npm run test:e2e` **54 passed, 0 failed**.

---

## 5. Accessibility and reduced motion

- The launcher stays a semantic `<button>` with `aria-label` ("Open/Hide Dash assistant"), `aria-expanded`, the global pink focus ring and Enter/Space activation.
- The canvas wrapper has `role="img"` and a descriptive label. No live region was added for activities, to avoid screen-reader noise.
- Under `prefers-reduced-motion`:
  - the autonomous scheduler and pointer gaze are off
  - reactions swap expression only (eyes, mouth, blush) with no body, arm or prop movement
  - the canvas renders only when the expression changes

---

## 6. Performance

- One rAF loop per visible instance. It stops when offscreen (`IntersectionObserver`) or the tab is hidden, and restarts on return. Timers and listeners are cleaned up on unmount, and materials, textures and geometry created per instance are disposed.
- No per-frame allocation in the hot path: a flat numeric pose and reused vectors and quaternions.
- The GLB is 1.6 MB, about the same as the previous model (1.65 MB). It is loaded once and shared by every instance.
- No layout shift: the wrapper keeps its `aspect-[8/9]` box, and framing is computed from the model bounds.
- Not measured: real-GPU frame rate. Testing ran on a software renderer, which isn't representative.

---

## 7. Improvement cycles

| # | Observed in browser | Fix | Retest |
|---|---|---|---|
| 1 | Reading illegible (book faced Dash). Raised arms hidden behind the head. Gaze shifts invisible. | Book opens toward the viewer. Wave, cheer and stretch reach outward so the paws clear the head. Eye travel widened. | Wave, stretch and cheer now read at 80 px |
| 2 | Book tiny, cream-on-white, covered by the paws | 1.3× book, raised and forward, paws on the bottom corners, text lines on the pages | Reads as "peeking over a book" |
| 3 | Approving didn't trigger `happy` unless the next status was exactly `synthesizing` | React on any awaiting → running transition. Added a status-routing QA harness. | awaiting → happy → reading → celebrate verified |
| 4 | During boba the eyes popped open for about 400 ms between sip and "ahh" | `‿` held until `^^` takes over | Sequence flows lift → sip → ahh |
| 5 | `concerned` almost identical to idle at launcher size | Ears fold back and droop, cup hugged to chest, small "o" mouth, blush fades, slight shiver | Distinct at 80 px |
| 6 | Hero Dash small and floaty (loose framing). Fur cool grey. | Tighter framing; warmer cream fur and warm key light | Matches the boards' warmth |
| 7 | Tight framing clipped ears during hops and the set-down cup | Balanced framing with more headroom above | Hop, stretch and reading frames fully in view |
| 8 | `curious` and `thinking` both used paw-to-chin | Curious leans in with an ear flop and keeps the cup; paw-to-chin is reserved for thinking | Distinct |
| 9 | SVG fallback still showed the old purple Dash | Restyled to the new identity | Verified with WebGL disabled |

---

## 8. Remaining limitations

- The book appears with a quick scale-in rather than being pulled from somewhere. Arms have no elbows: they are rounded stubs that pivot at the shoulder, as on the boards.
- The appearance expansion looks (Cozy hoodie, Explorer hat and satchel, Seasonal Santa hat) aren't built. The rig and build script are ready for removable accessory layers.
- Verified in Chrome desktop and mobile emulation only; Safari and Firefox weren't run.
- Real-GPU frame rate isn't measured (see §6).

---

## 9. Quality gate

| Gate | Result |
|---|---|
| Dash identity matches the requested concept (plush boba bunny, pink ears, scarf, paws) | ✅ |
| Polished at real sizes (56–288 px, mobile) | ✅ |
| Idle life subtle and noticeable | ✅ |
| Activities are character actions, not a moving sticker | ✅ arms, props, eye shapes |
| Believable boba sequence | ✅ |
| Hover and click responsive and varied | ✅ |
| Reactions use real state only | ✅ |
| Smooth, non-repetitive motion; interruptions resolve | ✅ |
| Reduced motion and keyboard | ✅ |
| No obstruction, layout shift or console errors; E2E green | ✅ |
| Existing assistant behaviour intact | ✅ |
| At least five browser-based improvement cycles | ✅ nine |

**PASS**
