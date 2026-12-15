"use client";

import { useState } from "react";
import type { ProjectBundle, ScreeningDecision } from "@/lib/schemas";
import { Button, EmptyState, Panel, Tag } from "@/components/ui";
import { FigureView } from "./FigureView";

const REASONS = [
  "Wrong population",
  "Wrong intervention or exposure",
  "Not primary research",
  "Duplicate",
  "No relevant outcome",
  "Other",
];

const DECISIONS: { value: ScreeningDecision["decision"]; label: string; tone: "mint" | "ember" | "acid" | "neutral" }[] = [
  { value: "include", label: "Include", tone: "mint" },
  { value: "exclude", label: "Exclude", tone: "ember" },
  { value: "maybe", label: "Maybe", tone: "acid" },
  { value: "undecided", label: "Reset", tone: "neutral" },
];

function prismaSource(counts: { identified: number; included: number; excluded: number; maybe: number; undecided: number }) {
  return `flowchart TD
  A["Records identified (n = ${counts.identified})"] --> B["Records screened (n = ${counts.identified})"]
  B --> C["Excluded (n = ${counts.excluded})"]
  B --> D["Included (n = ${counts.included})"]
  B --> E["Maybe — pending (n = ${counts.maybe})"]
  B --> F["Undecided (n = ${counts.undecided})"]`;
}

export function ScreeningTab({
  bundle,
  onChanged,
}: {
  bundle: ProjectBundle;
  onChanged: () => void;
}) {
  const { project, papers, screening } = bundle;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [reasonDraft, setReasonDraft] = useState<Record<string, string>>({});
  const [prismaSaved, setPrismaSaved] = useState(false);

  const byPaper = new Map(screening.map((d) => [d.paperId, d]));
  const counts = {
    identified: papers.length,
    included: papers.filter((p) => byPaper.get(p.id)?.decision === "include").length,
    excluded: papers.filter((p) => byPaper.get(p.id)?.decision === "exclude").length,
    maybe: papers.filter((p) => byPaper.get(p.id)?.decision === "maybe").length,
    undecided: papers.filter((p) => !byPaper.get(p.id) || byPaper.get(p.id)?.decision === "undecided").length,
  };

  async function save(paperId: string, decision: ScreeningDecision["decision"]) {
    setBusyId(paperId);
    try {
      const existing = byPaper.get(paperId);
      const res = await fetch(`/api/projects/${project.id}/screening`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paperId,
          decision,
          reason: reasonDraft[paperId] ?? existing?.reason ?? "",
          notes: notesDraft[paperId] ?? existing?.notes ?? "",
        }),
      });
      if (res.ok) onChanged();
    } finally {
      setBusyId(null);
    }
  }

  async function savePrismaFigure() {
    setPrismaSaved(false);
    const res = await fetch(`/api/projects/${project.id}/figures`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "mermaid",
        title: "PRISMA screening flow",
        caption: `Identified ${counts.identified}, included ${counts.included}, excluded ${counts.excluded}.`,
        source: prismaSource(counts),
      }),
    });
    if (res.ok) {
      setPrismaSaved(true);
      onChanged();
    }
  }

  if (!papers.length) {
    return (
      <EmptyState
        title="No papers to screen"
        description="Papers appear here after discovery finishes."
      />
    );
  }

  return (
    <div className="space-y-4">
      <Panel
        title="PRISMA screening"
        subtitle="Include or exclude each paper, record a reason, and keep a screening trail"
        action={
          <Button size="sm" variant="secondary" onClick={savePrismaFigure}>
            {prismaSaved ? "Added to Figures" : "Add PRISMA flow as figure"}
          </Button>
        }
      >
        <div className="flex flex-wrap gap-3 text-xs">
          <Tag tone="outline">Identified {counts.identified}</Tag>
          <Tag tone="mint">Included {counts.included}</Tag>
          <Tag tone="ember">Excluded {counts.excluded}</Tag>
          <Tag tone="acid">Maybe {counts.maybe}</Tag>
          <Tag tone="neutral">Undecided {counts.undecided}</Tag>
        </div>
        <div className="mt-4 rounded-[2px] border border-line bg-panel-2/40 p-4">
          <FigureView
            projectId={project.id}
            dataset={bundle.dataset}
            figure={{
              id: "prisma-preview",
              kind: "mermaid",
              title: "PRISMA screening flow",
              caption: "",
              source: prismaSource(counts),
              mime: null,
              createdAt: "",
              updatedAt: "",
            }}
          />
        </div>
      </Panel>

      <div className="space-y-3">
        {papers.map((paper, index) => {
          const decision = byPaper.get(paper.id);
          const current = decision?.decision ?? "undecided";
          const currentMeta = DECISIONS.find((d) => d.value === current);
          return (
            <Panel
              key={paper.id}
              title={`${String(index + 1).padStart(2, "0")} · ${paper.title}`}
              subtitle={`${paper.authors.slice(0, 3).join(", ")}${paper.authors.length > 3 ? " et al." : ""} · ${paper.year ?? "n.d."} · ${paper.venue ?? "unknown venue"}`}
              action={<Tag tone={currentMeta?.tone ?? "neutral"}>{currentMeta?.label ?? "Undecided"}</Tag>}
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {DECISIONS.map((d) => (
                    <Button
                      key={d.value}
                      size="sm"
                      variant={current === d.value ? "primary" : "ghost"}
                      loading={busyId === paper.id}
                      onClick={() => save(paper.id, d.value)}
                    >
                      {d.label}
                    </Button>
                  ))}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block">
                    <span className="label mb-1 block">Reason (for exclude / maybe)</span>
                    <select
                      className="h-9 w-full border border-line bg-panel-2 px-2 text-xs text-fg focus:border-pink focus:outline-none"
                      value={reasonDraft[paper.id] ?? decision?.reason ?? ""}
                      onChange={(e) => setReasonDraft((r) => ({ ...r, [paper.id]: e.target.value }))}
                    >
                      <option value="">—</option>
                      {REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="label mb-1 block">Screening note</span>
                    <input
                      className="h-9 w-full border border-line bg-panel-2 px-2 text-xs text-fg placeholder:text-muted focus:border-pink focus:outline-none"
                      placeholder="Optional note"
                      value={notesDraft[paper.id] ?? decision?.notes ?? ""}
                      onChange={(e) => setNotesDraft((n) => ({ ...n, [paper.id]: e.target.value }))}
                    />
                  </label>
                </div>
              </div>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
