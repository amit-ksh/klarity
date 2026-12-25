import type { Metadata } from "next";
import Link from "next/link";
import {
  Button,
  buttonStyles,
  ConsensusRing,
  HeatField,
  Logo,
  MetaRow,
  Orb,
  Panel,
  StatusChip,
  Tag,
  stanceLabel,
  stanceTone,
  type EvidenceStance,
} from "@/components/ui";
import { EdgePath, Reveal, Stagger, StaggerItem } from "@/components/ui/motion";

export const metadata: Metadata = {
  title: "Design system",
  description: "Tokens, type, components and motion for the Klarity research console.",
  alternates: { canonical: "/design" },
};

const swatches = [
  { name: "ink", hex: "#0A0A0C", role: "App background" },
  { name: "panel", hex: "#17161C", role: "Cards / panels" },
  { name: "panel-2", hex: "#201F27", role: "Raised / hover" },
  { name: "line", hex: "#2C2B34", role: "Hairlines" },
  { name: "paper", hex: "#F2F2F2", role: "Light rail" },
  { name: "fg", hex: "#F5F5F7", role: "Text" },
  { name: "muted", hex: "#8B8A96", role: "Secondary text" },
  { name: "pink", hex: "#FF3EA5", role: "Primary action" },
  { name: "acid", hex: "#E4F24A", role: "Contested / warning" },
  { name: "mint", hex: "#9EE6C4", role: "Supports / done" },
  { name: "lilac", hex: "#E2B6F2", role: "Pending" },
  { name: "ember", hex: "#FF5A36", role: "Contradicts / error" },
  { name: "blood", hex: "#B3001B", role: "Orb core" },
  { name: "violet", hex: "#8B5CF6", role: "Orb rim" },
];

const stances: EvidenceStance[] = ["supports", "contradicts", "mixed", "pending"];

const trace = [
  { step: "validate-project", primitive: "step.run", message: "Question accepted · 12 papers expected" },
  { step: "discover-literature", primitive: "step.run", message: "OpenAlex returned 12 results" },
  { step: "save-library", primitive: "step.run", message: "Pinned 3 most-cited papers" },
  { step: "fan-out-analysis", primitive: "step.sendEvent", message: "12 reviewers dispatched" },
  { step: "await-library-approval", primitive: "step.waitForEvent", message: "Waiting for the researcher" },
];

function Section({ id, title, kicker, children }: { id: string; title: string; kicker: string; children: React.ReactNode }) {
  return (
    <Reveal>
      <section id={id} className="scroll-mt-20 border-t border-line pt-10">
        <p className="label">{kicker}</p>
        <h2 className="mt-1 text-2xl font-medium tracking-tight">{title}</h2>
        <div className="mt-6">{children}</div>
      </section>
    </Reveal>
  );
}

function Swatch({ name, hex, role }: { name: string; hex: string; role: string }) {
  return (
    <div className="border border-line">
      <div className="h-16 w-full" style={{ background: `var(--color-${name})` }} />
      <div className="flex items-baseline justify-between gap-2 border-t border-line px-2 py-1.5">
        <span className="font-mono text-[11px] text-fg">{name}</span>
        <span className="font-mono text-[10px] text-muted">{hex}</span>
      </div>
      <p className="px-2 pb-2 text-[11px] text-muted">{role}</p>
    </div>
  );
}

export default function DesignSystemPage() {
  return (
    <div className="min-h-screen bg-ink">
      <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-4 border-b border-line bg-ink/90 px-4 py-3 backdrop-blur sm:px-6">
        <Link href="/" aria-label="Klarity home">
          <Logo />
        </Link>
        <div className="flex items-center gap-3">
          <Tag tone="outline">Design system v1</Tag>
          <Link href="/projects" className={buttonStyles({ variant: "primary", size: "sm" })}>
            Open workspace
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-10 px-4 pb-24 pt-8 sm:px-6 sm:pt-12">
        {/* ── hero ─────────────────────────────────────────────── */}
        <div className="relative">
          <Orb size="hero" className="pointer-events-none absolute right-0 top-0 hidden opacity-70 md:block" />
          <div className="relative">
            <p className="label">Klarity · foundations</p>
            <h1 className="display mt-3 max-w-2xl text-fg">
              A research lab console,
              <br />
              not a SaaS dashboard.
            </h1>
            <p className="mt-5 max-w-xl text-sm leading-6 text-muted">
              Every paper is a specimen. Surfaces stay flat, type does the hierarchy, and pink is
              reserved for action. Evidence colours mean one thing only.
            </p>
            <MetaRow
              className="mt-8"
              items={[
                { label: "Tokens", value: "14 colours" },
                { label: "Components", value: "8 primitives" },
                { label: "Motion", value: "ease-out · 200–400 ms" },
                { label: "Radius", value: "0–2 px" },
              ]}
            />
          </div>
        </div>

        {/* ── colour ───────────────────────────────────────────── */}
        <Section id="colour" kicker="01 · Foundations" title="Colour">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {swatches.map((s) => (
              <Swatch key={s.name} {...s} />
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <span className="label mr-2">Evidence</span>
            {stances.map((s) => (
              <Tag key={s} tone={stanceTone[s]} icon={s === "mixed" ? "⚠" : undefined}>
                {stanceLabel[s]}
              </Tag>
            ))}
          </div>
        </Section>

        {/* ── type ─────────────────────────────────────────────── */}
        <Section id="type" kicker="02 · Foundations" title="Type">
          <div className="space-y-5">
            <p className="display text-fg">Chironex Fleckeri</p>
            <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3">
              <p className="text-2xl font-medium tracking-tight">Panel title · 20 px</p>
              <p className="text-sm text-fg">Body · 14–15 px</p>
              <p className="text-xs text-muted">Small label · 12 px</p>
              <p className="label">Eyebrow · uppercase</p>
              <p className="mono">10.1038/s41586-024-0001-2</p>
            </div>
          </div>
        </Section>

        {/* ── actions ──────────────────────────────────────────── */}
        <Section id="actions" kicker="03 · Components" title="Actions">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Sync library</Button>
            <Button variant="secondary">Approve</Button>
            <Button variant="ghost">Skip for now</Button>
            <Button variant="danger">Delete project</Button>
            <Button loading>Analysing</Button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button size="sm">Small</Button>
            <Button size="sm" variant="secondary">
              Small secondary
            </Button>
            <Button size="sm" variant="ghost">
              Small ghost
            </Button>
          </div>
          <p className="mt-4 text-xs text-muted">
            Radius 0. No shadows. Hover shifts the fill, never the geometry.
          </p>
        </Section>

        {/* ── tags ─────────────────────────────────────────────── */}
        <Section id="tags" kicker="04 · Components" title="Specimen tags">
          <div className="flex flex-wrap items-center gap-3">
            <Tag tone="acid" icon="⚠">
              Contested
            </Tag>
            <Tag tone="mint">Done 2m ago</Tag>
            <Tag tone="lilac">Pending</Tag>
            <Tag tone="pink">New</Tag>
            <Tag tone="ember">Failed</Tag>
            <Tag tone="neutral">12 papers</Tag>
            <Tag tone="outline">2021–2026</Tag>
          </div>
        </Section>

        {/* ── panels ───────────────────────────────────────────── */}
        <Section id="panels" kicker="05 · Components" title="Panels & data">
          <div className="grid items-start gap-4 md:grid-cols-2">
            <Panel title="Chironex Fleckeri" subtitle="Sting system / Bell tissue" action={<Tag tone="mint">Done</Tag>}>
              <MetaRow
                items={[
                  { label: "Papers", value: "12" },
                  { label: "Years", value: "2019–2026" },
                  { label: "Consensus", value: "0.72" },
                ]}
              />
              <p className="mt-4 text-sm leading-6 text-muted">
                The bell tissue shows a density gradient that the sting system mirrors. Evidence is
                connected across 12 studies, three of which disagree on mechanism.
              </p>
            </Panel>

            <Panel title="Bell composition" subtitle="Supports vs contradicts">
              <div className="flex flex-wrap items-center gap-8">
                <ConsensusRing support={7} contradict={3} />
                <ConsensusRing support={4} contradict={4} size={96} legend={false} />
                <ConsensusRing support={2} contradict={8} size={96} legend={false} />
              </div>
            </Panel>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <HeatField intensity={0.3} tone="mint" className="h-28">
              <p className="label">Low density</p>
            </HeatField>
            <HeatField intensity={0.6} tone="acid" className="h-28">
              <p className="label">Contested</p>
            </HeatField>
            <HeatField intensity={0.95} tone="ember" className="h-28">
              <p className="label">Gap hotspot</p>
            </HeatField>
          </div>
        </Section>

        {/* ── status ───────────────────────────────────────────── */}
        <Section id="status" kicker="06 · Components" title="Floating status chips">
          <div className="flex flex-wrap gap-6">
            <StatusChip label="Analysing 12 papers" meta="In progress · 8 of 12" tag="Pending" tone="lilac" />
            <StatusChip label="Evidence graph" meta="Done 1m ago" tag="Done" tone="mint" />
            <StatusChip label="Discovery" meta="Rate limited · retrying" tag="⚠" tone="acid" />
          </div>
        </Section>

        {/* ── brand ────────────────────────────────────────────── */}
        <Section id="brand" kicker="07 · Brand moments" title="Orbs">
          <div className="relative flex min-h-56 items-center justify-center overflow-hidden border border-line bg-panel px-6 py-10">
            <Orb size="hero" className="absolute left-1/4 top-1/2 -translate-y-1/2 opacity-80" />
            <Orb size="lg" tone="violet" className="absolute right-1/4 top-1/3 opacity-70" />
            <div className="relative flex flex-col items-center gap-6 text-center">
              <Logo />
              <p className="max-w-sm text-sm text-muted">
                Soft blurred orbs live in the logo, hero, empty states and “thinking” states. They
                drift on an 8–12 s loop.
              </p>
              <div className="flex items-end gap-4">
                <Orb size="sm" />
                <Orb size="md" tone="mint" />
                <Orb size="lg" tone="ember" />
              </div>
            </div>
          </div>
        </Section>

        {/* ── motion ───────────────────────────────────────────── */}
        <Section id="motion" kicker="08 · Motion" title="Trace & edges">
          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Pipeline trace" subtitle="Rows slide in · 40 ms stagger">
              <Stagger className="space-y-2">
                {trace.map((t) => (
                  <StaggerItem key={t.step}>
                    <div className="flex items-start gap-3 border border-line bg-panel-2 px-3 py-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-pink" />
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] text-fg">{t.step}</p>
                        <p className="truncate text-[11px] text-muted">{t.message}</p>
                      </div>
                      <Tag tone="outline" className="ml-auto shrink-0">
                        {t.primitive}
                      </Tag>
                    </div>
                  </StaggerItem>
                ))}
              </Stagger>
            </Panel>

            <Panel title="Evidence edges" subtitle="Drawn with pathLength">
              <svg viewBox="0 0 320 140" className="w-full" role="img" aria-label="Evidence graph edges">
                <EdgePath d="M40 40 C 120 20, 180 20, 280 46" tone="mint" />
                <EdgePath d="M40 100 C 120 120, 180 120, 280 92" tone="ember" delay={0.1} />
                <EdgePath d="M40 70 C 120 64, 180 76, 280 70" tone="acid" delay={0.2} />
                {[
                  { x: 40, y: 40, label: "P1" },
                  { x: 40, y: 100, label: "P2" },
                  { x: 40, y: 70, label: "P3" },
                  { x: 280, y: 46, label: "T1" },
                  { x: 280, y: 92, label: "T2" },
                  { x: 280, y: 70, label: "T3" },
                ].map((n) => (
                  <g key={n.label}>
                    <circle cx={n.x} cy={n.y} r="7" fill="var(--color-panel-2)" stroke="var(--color-line)" />
                    <text x={n.x} y={n.y + 2.5} textAnchor="middle" fontSize="6" fill="var(--color-muted)">
                      {n.label}
                    </text>
                  </g>
                ))}
              </svg>
              <p className="mt-2 text-xs text-muted">
                Edges carry evidence semantics: mint supports, ember contradicts, acid mixed.
              </p>
            </Panel>
          </div>
        </Section>

        {/* ── rules ────────────────────────────────────────────── */}
        <Section id="rules" kicker="09 · Guardrails" title="Don’t">
          <ul className="grid gap-2 text-sm text-muted md:grid-cols-2">
            {[
              "No rounded SaaS cards and no drop shadows.",
              "Pink is for actions only — never decoration.",
              "Never use evidence colours for anything but evidence.",
              "No bounce easing; keep durations between 200–400 ms.",
              "Radii stay at 0–2 px; circles only for orbs and avatars.",
              "Motion must collapse under prefers-reduced-motion.",
            ].map((rule) => (
              <li key={rule} className="flex gap-2 border border-line bg-panel px-3 py-2">
                <span aria-hidden className="text-ember">
                  ×
                </span>
                {rule}
              </li>
            ))}
          </ul>
        </Section>
      </main>
    </div>
  );
}
