# Asset manifest

## `dash-concept-activity-board.png`

- Type: generated 3×3 activity/concept board.
- Purpose: visual inspiration for a plush, friendly bunny performing varied actions.
- Suggested use: reference for activity planning, pose variety and expression exploration.
- Not production-ready as a sprite sheet: the cells are not guaranteed to have exact equal spacing, consistent scale or clean grid boundaries.
- Not the verified Klarity Dash artwork.
- Do not replace the current Dash with this concept.
- Do not crop into production sprites without inspecting cell boundaries, transparency and pose consistency.

## Required production assets to identify or create from the real Dash

The coding agent should create an asset map based on the existing source artwork. Suggested names:

- `dash-idle`
- `dash-blink`
- `dash-curious`
- `dash-happy`
- `dash-thinking`
- `dash-sleepy`
- `dash-wave`
- `dash-stretch`
- `dash-boba-start`
- `dash-boba-sip`
- `dash-boba-finish`
- `dash-celebrate`

These names are logical states, not a requirement to create separate files if the existing format supports layered animation.

Preferred approach:
1. Reuse existing vector/layered/rigged artwork if available.
2. If raster-only, create carefully aligned transparent poses from the real Dash reference.
3. Maintain consistent character scale, baseline, lighting and crop across states.
4. Avoid generated text, labels or UI baked into character art.
5. Keep the actual source/master artwork editable.
