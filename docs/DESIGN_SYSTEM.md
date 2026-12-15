# Klarity — Design System

Two references, one language:

1. **reRelay mark.** Soft, blurred red/orange/violet orbs on a pale grey field, with a heavy, tight grotesk wordmark. Used for **brand moments**: the logo, landing hero, empty states and "thinking" states.
2. **Specimen dashboard ("Chironex Fleckeri").** Near-black canvas, a thin white icon rail, a huge light-weight title with a metadata row, hard-edged dark panels, flat coloured labels and a hot-pink primary action. Used for the **workspace**.

The feel is a *research lab console*. Each paper is treated like a specimen under study.

## Tokens (`src/app/globals.css` › `@theme`)

| Token | Hex | Use |
|---|---|---|
| `ink` | `#0A0A0C` | App background |
| `panel` | `#17161C` | Cards, right-hand panels |
| `panel-2` | `#201F27` | Hover / raised |
| `line` | `#2C2B34` | Hairline borders, dividers in metadata rows |
| `paper` | `#F2F2F2` | Icon rail, landing light sections |
| `fg` / `muted` | `#F5F5F7` / `#8B8A96` | Text |
| `pink` | `#FF3EA5` | Primary action ("Sync" in the ref), links, focus ring |
| `acid` | `#E4F24A` | Warning labels, **contested** evidence |
| `mint` | `#9EE6C4` | Done labels, **supports** edges |
| `lilac` | `#E2B6F2` | Pending labels |
| `ember` | `#FF5A36` | **Contradicts** edges, errors |
| `blood` → `violet` | `#B3001B` → `#8B5CF6` | Orb gradients only |

Evidence semantics stay consistent everywhere: **mint = supports, ember = contradicts, acid = mixed/contested, lilac = pending.**

## Type

- **Geist Sans** for UI and display, **Geist Mono** for IDs, DOIs and timestamps (loaded via `next/font`).
- **Display:** 56–88px, weight 400–500, tracking −0.02em. Used for the project title, like "Chironex Fleckeri".
- **Metadata row:** 13px label in `fg` over a value in `muted`, separated by 1px `line` verticals (Species | Length | Weight → Papers | Years | Consensus).
- **Body:** 14–15px. Small labels: 12px.

## Shape & layout

- **Radius 0–2px.** Panels and tags are hard-edged. Circles are reserved for orbs and avatars.
- **Workspace grid:**
  - 48px white icon rail on the left.
  - Top bar: breadcrumb `Project EV-024`, centred tabs, search, then a pink primary action on the right.
  - Hero: title plus metadata row.
  - Main canvas: graph or library.
  - Right column of stacked panels, about 260px wide, for selected paper or theme details.
- **Floating status chips** bottom-left, like "Discharge simulation · Done 2m ago". These map to workflow steps: "Analysing 12 papers · Pending", "Evidence graph · Done 1m ago".

## Components (to build in `src/components/ui/`)

| Component | Spec |
|---|---|
| `Button` | Primary: pink bg, ink text, no radius. Secondary: white bg, ink text. Ghost: text-only `fg`. |
| `Tag` | `.tag` + colour (acid / mint / lilac / pink). Optional leading icon (⚠). |
| `Panel` | `.panel` with a 20px title and optional `muted` subtitle ("Sting System / Bell tissue"). |
| `MetaRow` | Label/value pairs with vertical hairlines |
| `StatusChip` | Dark panel row + tag overlapping its top-right corner |
| `Orb` | Blurred radial gradient. Sizes sm / md / hero; slow drift animation for "thinking". |
| `ConsensusRing` | Concentric ring visual (from "Bell Composition") showing supports vs contradicts share |
| `HeatField` | Blurred gradient tile (from "Sting System") for topic density / gap intensity |

## Motion (framer-motion)

- Use ease-out springs; avoid bounce. Durations 200–400ms.
- Pipeline trace lines slide in from below and stagger by 40ms.
- Graph nodes ease to their force-layout positions. Edges draw with `pathLength`.
- Orbs drift slowly (8–12s loops) and pulse while an LLM step runs.
- Respect `prefers-reduced-motion`.

## Implementation

Live reference: **`/design`** (`src/app/design/page.tsx`). Import everything from
`@/components/ui`; it is the single entry point.

| Component | File | Notes |
|---|---|---|
| `Button` / `buttonStyles` | `Button.tsx` | `primary · secondary · ghost · danger`, `sm · md`, `loading`. Use `buttonStyles()` for `<Link>`. |
| `Tag` / `stanceTone` | `Tag.tsx` | Tones `acid · mint · lilac · pink · ember · neutral · outline`. Evidence semantics exported as `stanceTone` / `stanceLabel`. |
| `Panel` | `Panel.tsx` | `title`, `subtitle`, `action`, `bodyClassName`. Hard edges, no shadow. |
| `MetaRow` | `MetaRow.tsx` | `items: { label, value }[]`, vertical hairlines. |
| `StatusChip` | `StatusChip.tsx` | Workflow row with an overlapping corner tag. |
| `Orb` | `Orb.tsx` | `size sm · md · lg · hero`, tones `brand · mint · ember · violet · acid`; `animate` drift or `pulse`. Pure CSS animation (`motion-safe:`). |
| `ConsensusRing` | `ConsensusRing.tsx` | Normalises raw counts or shares; outer ring = supports, inner = contradicts; animates with framer-motion. |
| `HeatField` | `HeatField.tsx` | Blurred gradient tile, `intensity` 0–1. |
| Motion primitives | `motion.tsx` | `Reveal`, `Stagger`, `StaggerItem`, `TraceRow`, `EdgePath`. All no-op under `prefers-reduced-motion`. |

**Animation split:** ambient loops (orb drift, breathing, scanline) are Tailwind CSS
animations declared in `@theme`; orchestrated motion (trace stagger, edge draw, ring fill)
uses framer-motion. GSAP is deliberately not a dependency — one motion library is enough,
and the architecture already standardises on framer-motion.

```tsx
import { Button, MetaRow, Panel, Tag, stanceTone } from "@/components/ui";

<Panel title="Chironex Fleckeri" subtitle="Sting system" action={<Tag tone="mint">Done</Tag>}>
  <MetaRow items={[{ label: "Papers", value: 12 }, { label: "Years", value: "2019–2026" }]} />
</Panel>
```

## Don'ts

- No rounded "SaaS card" look and no drop shadows; separation comes from flat contrast.
- Pink is for actions only, never decoration.
- Don't use evidence colours for anything that isn't evidence state.
