"use client";

import { useState } from "react";
import type { ProjectBundle } from "@/lib/schemas";
import {
  Button,
  ConsensusRing,
  EmptyState,
  Panel,
  Tag,
  stanceLabel,
  stanceTone,
  type TagTone,
} from "@/components/ui";
import { SourceSheet, type SourceTarget } from "./SourceSheet";
import { statusLabel } from "./status";

const consensusTone = (consensus: number): TagTone =>
  consensus > 0.5 ? "mint" : consensus < 0 ? "ember" : "acid";

export function EvidenceTab({ bundle }: { bundle: ProjectBundle }) {
  const { graph, papers, project } = bundle;
  const [source, setSource] = useState<SourceTarget | null>(null);

  if (!graph) {
    return (
      <EmptyState
        title="Evidence graph not built yet"
        description={
          project.status === "awaiting-approval"
            ? "Approve the library to connect evidence across papers."
            : `The graph is built after approval. Current status: ${statusLabel[project.status]}.`
        }
      />
    );
  }

  const byId = new Map(papers.map((p) => [p.id, p]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-line bg-panel px-4 py-3">
        <div>
          <p className="text-sm font-medium text-fg">
            {graph.themes.length} themes connected across {papers.length} papers
          </p>
          <p className="mt-0.5 text-xs text-muted">
            Built by {graph.engine} · {new Date(graph.builtAt).toLocaleString()}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Tag tone="mint">Supports</Tag>
          <Tag tone="ember">Contradicts</Tag>
          <Tag tone="acid">Mixed</Tag>
        </div>
      </div>

      <div className="columns-1 gap-4 xl:columns-2">
        {graph.themes.map((theme) => {
          const supports = theme.links.filter((l) => l.stance === "supports").length;
          const contradicts = theme.links.filter((l) => l.stance === "contradicts").length;
          const mixed = theme.links.filter((l) => l.stance === "mixed").length;
          return (
            <Panel
              key={theme.id}
              title={theme.label}
              subtitle={theme.statement}
              className="mb-4 break-inside-avoid h-auto!"
              action={
                <Tag tone={consensusTone(theme.consensus)}>
                  consensus {theme.consensus.toFixed(2)}
                </Tag>
              }
            >
              <div className="flex flex-wrap items-start gap-6">
                <ConsensusRing
                  support={supports}
                  contradict={contradicts + mixed}
                  size={112}
                  legend
                />
                <div className="min-w-0 flex-1 space-y-3">
                  {theme.links.map((link) => {
                    const paper = byId.get(link.paperId);
                    return (
                      <div key={`${theme.id}-${link.paperId}`} className="border-l border-line pl-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Tag tone={stanceTone[link.stance]}>{stanceLabel[link.stance]}</Tag>
                          <span className="mono">{paper?.year ?? "n.d."}</span>
                          {paper && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="ml-auto"
                              onClick={() =>
                                setSource({
                                  paper,
                                  evidence: link.evidence,
                                  engine: graph.engine,
                                })
                              }
                            >
                              Verify
                            </Button>
                          )}
                        </div>
                        <p className="mt-1 text-xs font-medium leading-5 text-fg">
                          {paper?.title ?? link.paperId}
                        </p>
                        <p className="mt-0.5 text-xs leading-5 text-muted">{link.evidence}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Panel>
          );
        })}
      </div>
      <SourceSheet target={source} onClose={() => setSource(null)} />
    </div>
  );
}
