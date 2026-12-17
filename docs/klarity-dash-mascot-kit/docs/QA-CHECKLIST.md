# Dash QA checklist

## Identity and visual quality
- [ ] Production Dash identity preserved.
- [ ] Character readable at actual rendered size.
- [ ] Facial expressions are clear and consistent.
- [ ] No clipping, blur, aliasing or awkward crop.
- [ ] No unnecessary decoration or visual noise.
- [ ] Mobile and desktop layouts both look intentional.

## Idle life
- [ ] Natural blink.
- [ ] Subtle breathing/settling.
- [ ] Occasional gaze/ear movement where supported.
- [ ] Idle timing is varied.
- [ ] No repetitive or distracting loop.
- [ ] Offscreen/hidden behavior is efficient.

## Activities
- [ ] Boba sequence is believable if assets support it.
- [ ] Curious look.
- [ ] Stretch or posture adjustment.
- [ ] Wave or acknowledgment.
- [ ] Sleepy moment.
- [ ] Brief celebration.
- [ ] Activities return to idle.
- [ ] No conflicting animation transforms.
- [ ] Cooldowns prevent immediate repeats.

## Interactions
- [ ] Hover response is immediate and subtle.
- [ ] Hover does not replay continuously.
- [ ] Click reaction is clear.
- [ ] Existing assistant opens correctly.
- [ ] Keyboard focus and activation work.
- [ ] Touch works.
- [ ] Optional drag does not interfere with layout.

## Workflow awareness
- [ ] Only real app events are used.
- [ ] Research start reaction works.
- [ ] Analysis/thinking reaction works.
- [ ] Approval reaction works if state exists.
- [ ] Discovery/gap/completion reactions work if state exists.
- [ ] Error reaction is reassuring and does not hide error UI.
- [ ] Duplicate events do not spam reactions.

## Quality and regression
- [ ] Reduced-motion preference respected.
- [ ] No layout shifts.
- [ ] No excessive CPU/GPU use.
- [ ] No timer/listener leaks.
- [ ] Existing assistant behavior unchanged.
- [ ] No console errors.
- [ ] Build/lint/tests pass where available.
- [ ] Browser tested at desktop and mobile widths.
- [ ] Five improvement cycles documented.

## Completion
- [ ] `docs/QA-REPORT.md` created in the application repository.
- [ ] Final status is honestly marked PASS or NOT YET PASS.
