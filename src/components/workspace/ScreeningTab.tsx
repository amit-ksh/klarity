"use client";

import { useState } from "react";
import type { ProjectBundle, ScreeningDecision } from "@/lib/schemas";
import { Button, EmptyState, Panel, Tag } from "@/components/ui";
import { FigureView } from "./FigureView";
import { Can, useCan } from "./role";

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
  const { project, papers, screening, votes, members, assignments, viewer } = bundle;
  const canEdit = useCan("editor");
  const [mineOnly, setMineOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
  const conflicts = screening.filter((d) => d.conflict).length;
  const mine = new Set(assignments.filter((a) => a.userId === viewer?.userId).map((a) => a.paperId));
  const shown = mineOnly ? papers.filter((p) => mine.has(p.id)) : papers;

  /** Your own decision; before votes existed there is only the combined one. */
  const ownDecision = (paperId: string) => {
    const forPaper = votes.filter((v) => v.paperId === paperId);
    return forPaper.length ? forPaper.find((v) => v.userId === viewer?.userId) : byPaper.get(paperId);
  };

  async function save(paperId: string, decision: ScreeningDecision["decision"], resolve = false) {
    setBusyId(paperId);
    setError(null);
    try {
      const existing = ownDecision(paperId);
      const res = await fetch(`/api/projects/${project.id}/screening`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paperId,
          decision,
          reason: reasonDraft[paperId] ?? existing?.reason ?? "",
          notes: notesDraft[paperId] ?? existing?.notes ?? "",
          resolve,
        }),
      });
      if (res.ok) onChanged();
      else setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Could not save");
    } catch {
      setError("Could not save the decision. Try again.");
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
          <Can role="editor">
            <Button size="sm" variant="secondary" onClick={savePrismaFigure}>
              {prismaSaved ? "Added to Figures" : "Add PRISMA flow as figure"}
            </Button>
          </Can>
        }
      >
        <div className="flex flex-wrap gap-3 text-xs">
          <Tag tone="outline">Identified {counts.identified}</Tag>
          <Tag tone="mint">Included {counts.included}</Tag>
          <Tag tone="ember">Excluded {counts.excluded}</Tag>
          <Tag tone="acid">Maybe {counts.maybe}</Tag>
          <Tag tone="neutral">Undecided {counts.undecided}</Tag>
          {conflicts > 0 && <Tag tone="ember">Conflicts {conflicts}</Tag>}
        </div>
        {members.length > 1 && (
          <label className="mt-3 flex items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={mineOnly}
              onChange={(e) => setMineOnly(e.target.checked)}
              className="h-3.5 w-3.5 accent-pink"
            />
            Only papers assigned to me ({mine.size})
          </label>
        )}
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

      {error && (
        <p className="border border-ember/40 bg-ember/10 px-4 py-2 text-sm text-ember" role="alert">
          {error}
        </p>
      )}

      <div className="space-y-3">
        {shown.map((paper) => {
          const index = papers.indexOf(paper);
          const combined = byPaper.get(paper.id);
          const decision = ownDecision(paper.id);
          const current = decision?.decision ?? "undecided";
          const paperVotes = votes.filter((v) => v.paperId === paper.id && v.decision !== "undecided");
          const result = combined?.decision ?? "undecided";
          const resultMeta = DECISIONS.find((d) => d.value === result);
          const resultLabel = result === "undecided" ? "Undecided" : resultMeta?.label;
          return (
            <Panel
              key={paper.id}
              title={`${String(index + 1).padStart(2, "0")} · ${paper.title}`}
              subtitle={`${paper.authors.slice(0, 3).join(", ")}${paper.authors.length > 3 ? " et al." : ""} · ${paper.year ?? "n.d."} · ${paper.venue ?? "unknown venue"}`}
              action={
                combined?.conflict ? (
                  <Tag tone="ember">Conflict</Tag>
                ) : (
                  <Tag tone={resultMeta?.tone ?? "neutral"}>{resultLabel}</Tag>
                )
              }
            >
              <div className="space-y-3">
                {members.length > 1 && paperVotes.length > 0 && (
                  <ul className="space-y-1 text-xs text-muted" aria-label="Reviewer decisions">
                    {paperVotes.map((v) => (
                      <li key={v.userId}>
                        <span className="text-fg">{v.userName}</span>: {v.decision}
                        {v.reason ? ` · ${v.reason}` : ""}
                        {v.notes ? ` · ${v.notes}` : ""}
                      </li>
                    ))}
                    {combined?.resolvedBy && (
                      <li>
                        Settled as {combined.decision} by {combined.resolvedBy}
                      </li>
                    )}
                  </ul>
                )}
                {combined?.conflict && canEdit && (
                  <div className="flex flex-wrap items-center gap-2 border border-ember/40 bg-ember/10 px-3 py-2 text-xs text-fg">
                    <span className="flex-1">Reviewers disagree. After discussing it, settle on:</span>
                    {DECISIONS.filter((d) => d.value !== "undecided").map((d) => (
                      <Button
                        key={d.value}
                        size="sm"
                        variant="secondary"
                        loading={busyId === paper.id}
                        onClick={() => save(paper.id, d.value, true)}
                      >
                        {d.label}
                      </Button>
                    ))}
                  </div>
                )}
                {canEdit && (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      {members.length > 1 && <span className="text-xs text-muted">Your decision</span>}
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
                  </>
                )}
              </div>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
