# Animation and asset specification

## State model

Use one primary activity/mood at a time, with optional subtle idle layers where safe.

Suggested high-level states:
- `idle`
- `curious`
- `happy`
- `thinking`
- `sleepy`
- `boba`
- `wave`
- `stretch`
- `celebrate`
- `concerned`

Suggested priority (highest first):
1. User interaction (click/keyboard/touch)
2. Important workflow reaction (error/completion)
3. Explicit assistant state (listening/thinking/responding if already supported)
4. Workflow context
5. Autonomous activity
6. Base idle

Do not allow low-priority idle activities to interrupt user actions or important workflow reactions.

## Suggested activity timing

These are starting points, not rigid requirements:
- Blink: brief, irregular, with randomized intervals.
- Breathing: slow and subtle.
- Gaze shift: occasional, brief.
- Ear wiggle: short and rare.
- Boba: a small multi-beat sequence, with a natural pause at the sip.
- Stretch: occasional, with a held pose.
- Celebration: brief, reserved for meaningful success.

## Transition rules

- Each activity has an entry, hold and exit/settle phase.
- Return to a known neutral pose.
- Interruptions must not leave the character stuck halfway through an action.
- Avoid simultaneous animations controlling the same transform.
- Do not restart an animation every render.
- Prevent immediate repetition.

## Asset rules

- Use actual Dash artwork as the canonical reference.
- Keep a consistent baseline and bounding box across poses.
- Keep transparent backgrounds where needed.
- Avoid clipping ears, paws, cup or accessories.
- Avoid changing facial identity between generated frames.
- If using sprite sheets, verify equal cell dimensions and inspect every crop.
- If using separate pose images, align scale and anchor point.
- If using layered artwork, keep transform origins consistent.

## Accessibility and performance

- Respect `prefers-reduced-motion`.
- In reduced-motion mode, prefer static expression changes or very subtle fades.
- Pause autonomous animations when hidden/offscreen where practical.
- Clean up timers and listeners.
- Keep the mascot out of the way of core content and controls.
