# Pass 7 — Creative director review and repeated improvement

Act as a demanding creative director, character animator and QA engineer.

Do not merely produce a review. Inspect the live app, identify shortcomings and fix them.

Evaluate:
1. Does Dash feel alive before the user interacts?
2. Does it look like the original Klarity mascot?
3. Is the character visually premium at real UI size?
4. Are facial expressions readable?
5. Does boba sipping look like an action rather than a whole-image bounce?
6. Do idle activities feel varied but calm?
7. Do hover and click responses feel delightful?
8. Are reactions contextually appropriate?
9. Are transitions smooth and coherent?
10. Does the mascot ever distract, obstruct or degrade performance?

Perform at least five full cycles:
- Observe the live browser.
- Test idle and interaction states.
- Identify the highest-impact real weakness.
- Implement a focused improvement.
- Reload/retest the browser.
- Record the outcome.

Do not manufacture criticisms or make gratuitous changes. Each cycle must improve a real issue or verify that a suspected issue is not present.

Use `docs/QA-CHECKLIST.md` and create/update `docs/QA-REPORT.md` in the app repository. The final status must be `PASS` or `NOT YET PASS`.

If not passed, list the remaining blockers and the next best improvement. Never claim visual quality based only on source code or a successful build.
