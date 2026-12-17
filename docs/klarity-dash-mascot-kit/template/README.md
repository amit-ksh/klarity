# Optional React mascot template

This is a lightweight reference scaffold, not a drop-in replacement for Klarity's existing mascot. Adapt it to the app's actual framework, component conventions, styling tokens and current Dash artwork.

## Files

- `src/DashMascot.tsx`: React component with an idle activity scheduler, hover/click reactions, reduced-motion awareness and workflow mood prop.
- `styles/dash-mascot.css`: state-based CSS motion.
- `integration-example.tsx`: example of wiring real product state.

## Integration steps

1. Inspect the existing mascot component and its public props.
2. Decide whether this template can be adapted or whether existing code should be extended instead.
3. Replace `assets` paths with real Dash artwork or the existing animation implementation.
4. Connect `mood` to real Klarity state. Do not use demo timers as real workflow progress.
5. Keep the existing assistant-open handler.
6. Verify reduced motion and keyboard access.
7. Run browser QA.

The default paths are placeholders. The package includes a concept board, not production-ready individual pose files.
