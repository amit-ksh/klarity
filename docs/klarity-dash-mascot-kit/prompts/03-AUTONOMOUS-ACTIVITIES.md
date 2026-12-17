# Pass 3 — Autonomous activities and boba animation

Act as a professional character animator and interaction engineer.

Make Dash subtly alive when the user is not interacting. Implement a coordinated activity/state system rather than running unrelated animation loops.

Core idle life:
- Natural blink at varied intervals.
- Gentle breathing or body settling.
- Small independent ear movement if supported.
- Occasional curious gaze shift.
- Tiny posture adjustment.

Autonomous activity library:
1. Boba break: paws hold or reach for cup → cup moves toward mouth → sip pause → satisfied expression → cup returns to rest.
2. Curious look: eyes/gaze shift → head tilt → ears react → settle.
3. Stretch: paws/body extend → short hold → relax.
4. Tiny wave: raise paw → wave briefly → return to idle.
5. Sleepy beat: slow blink/yawn → short sleepy pose → wake and settle.
6. Research moment: glance at a paper/book or thoughtful pose if the existing assets support it.
7. Small celebration: brief joyful bounce or ear perk, used sparingly.

Requirements:
- Use cooldowns and weighted activity selection.
- Avoid immediate repeats.
- Activities must be interruptible by user interaction and assistant opening.
- Prevent conflicting full-body animations.
- Return smoothly to idle.
- Pause or reduce activity when offscreen, hidden, backgrounded or when reduced motion is enabled.
- Do not create a distracting constant loop.
- Do not simulate a complex boba sip by simply moving the entire mascot up and down.
- If the real artwork lacks a cup or independently movable parts, document the missing asset requirement and use the most honest graceful fallback.

Use `docs/ANIMATION-AND-ASSET-SPEC.md` and the concept board only as references. Test every implemented activity in the browser and log results.
