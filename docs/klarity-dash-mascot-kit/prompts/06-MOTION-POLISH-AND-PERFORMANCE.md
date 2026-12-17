# Pass 6 — Motion polish, accessibility and performance

Act as a motion design lead and performance-focused frontend engineer.

Review every transition and activity for quality.

Motion quality:
- Use natural easing and sensible durations.
- Add secondary movement only when it supports the main action.
- Avoid linear robotic motion, abrupt resets, jitter, flicker and exaggerated bounce.
- Keep idle motion low-amplitude.
- Avoid multiple simultaneous transforms fighting over the same element.
- Make every activity resolve into a stable idle pose.
- Use consistent timing and expressive holds.

Engineering:
- Avoid unnecessary rerenders and animation timers.
- Clean up timers/listeners on unmount.
- Pause nonessential activity when not visible.
- Respect `prefers-reduced-motion`.
- Avoid layout shifts and expensive continuous filters.
- Ensure no pointer tracking or animation blocks core app interactions.
- Test mobile performance and low-motion mode.

Inspect actual browser output. Refactor animation ownership if multiple effects compete. Record any trade-offs and test results.
