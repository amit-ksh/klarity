"use client";

import type { Gap, ProjectBundle } from "@/lib/schemas";
import { EmptyState, Panel, Progress, Tag, type TagTone } from "@/components/ui";
import { statusLabel } from "./status";

const kindTone: Record<Gap["kind"], TagTone> = {
  contradiction: "ember",
  methodological: "acid",
  population: "lilac",
  temporal: "neutral",
  unexplored: "pink",
};

const kindLabel: Record<Gap["kind"], string> = {
  contradiction: "Contradiction",
  methodological: "Methodological",
  population: "Population",
  temporal: "Temporal",
  unexplored: "Unexplored",
};

export function GapsTab({ bundle }: { bundle: ProjectBundle }) {
  const { gaps, papers, project } = bundle;

  if (!gaps.length) {
    return (
      <EmptyState
        title="No gaps surfaced yet"
        description={
          project.status === "awaiting-approval"
            ? "Approve the library to run the gap finder."
            : `Gaps are found after synthesis. Current status: ${statusLabel[project.status]}.`
        }
      />
    );
  }

  const byId = new Map(papers.map((p) => [p.id, p]));

  return (
    <div className="columns-1 gap-4 xl:columns-2">
      {gaps.map((gap) => (
        <Panel
          key={gap.id}
          title={gap.title}
          subtitle={gap.question}
          className="mb-4 break-inside-avoid h-auto!"
          action={<Tag tone={kindTone[gap.kind]}>{kindLabel[gap.kind]}</Tag>}
        >
          <p className="text-sm leading-6 text-muted">{gap.rationale}</p>
          <div className="mt-4">
            <Progress
              value={Math.round(gap.confidence * 100)}
              max={100}
              label="Confidence"
              tone={gap.confidence > 0.65 ? "mint" : gap.confidence > 0.5 ? "acid" : "ember"}
            />
          </div>
          {gap.paperIds.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <p className="label mb-1.5">Linked papers</p>
              <ul className="space-y-1">
                {gap.paperIds.map((id) => (
                  <li key={id} className="truncate text-xs text-muted">
                    <span className="font-mono text-fg">{id}</span> · {byId.get(id)?.title ?? "unknown"}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>
      ))}
    </div>
  );
}
