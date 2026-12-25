"use client";

import { useState } from "react";
import type { ProjectBundle } from "@/lib/schemas";
import { Button, EmptyState, Panel, Tag } from "@/components/ui";
import { Can } from "./role";

const FLAG_LABELS: Record<string, string> = {
  "missing-doi": "No DOI or link",
  "missing-metadata": "Missing year/venue",
  preprint: "Preprint",
  duplicate: "Duplicate reference",
  unverified: "Lookup failed",
  unmatched: "No OpenAlex match",
};

function statusFor(checked: boolean, result?: ProjectBundle["integrity"][number]) {
  if (!checked || !result) return { label: "Not checked", tone: "neutral" as const };
  if (result.retracted) return { label: "Retracted", tone: "ember" as const };
  if (result.parody) return { label: "Parody", tone: "ember" as const };
  if (result.status === "error") return { label: "Unverified", tone: "acid" as const };
  return { label: "Clear", tone: "mint" as const };
}

export function IntegrityTab({
  bundle,
  onChanged,
}: {
  bundle: ProjectBundle;
  onChanged: () => void;
}) {
  const { project, papers, integrity } = bundle;
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const byPaper = new Map(integrity.map((r) => [r.paperId, r]));
  const checkedCount = papers.filter((p) => byPaper.has(p.id)).length;
  const retractedCount = integrity.filter((r) => r.retracted || r.parody).length;
  const flaggedCount = integrity.filter((r) => r.flags.length > 0).length;

  async function run(force: boolean) {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/integrity`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Integrity check failed");
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  if (!papers.length) {
    return (
      <EmptyState
        title="No papers to check"
        description="Integrity checks run against the papers in your library once discovery finishes."
      />
    );
  }

  return (
    <div className="space-y-4">
      <Panel
        title="Research integrity checks"
        subtitle="Retraction and parody status from OpenAlex (by DOI, or title match) plus local metadata checks"
        action={
          <Can role="editor">
            <Button size="sm" onClick={() => run(checkedCount > 0)} loading={running}>
              {checkedCount === 0 ? "Run integrity check" : "Re-run check"}
            </Button>
          </Can>
        }
      >
        <div className="flex flex-wrap gap-3 text-xs">
          <Tag tone="outline">Papers {papers.length}</Tag>
          <Tag tone="mint">Checked {checkedCount}</Tag>
          <Tag tone={retractedCount ? "ember" : "neutral"}>Retracted / parody {retractedCount}</Tag>
          <Tag tone={flaggedCount ? "acid" : "neutral"}>With flags {flaggedCount}</Tag>
        </div>
        <p className="mt-3 text-xs leading-5 text-muted">
          Each paper is looked up in OpenAlex and checked for <code className="mono">is_retracted</code>{" "}
          and <code className="mono">is_parody</code>. Local checks flag missing DOIs, incomplete
          metadata, preprints and duplicates. Results are cached per paper; re-run to refresh.
          These checks are advisory — always confirm on the publisher&apos;s site or Retraction Watch.
        </p>
        {error && (
          <p className="mt-3 text-xs text-ember" role="alert">
            {error}
          </p>
        )}
      </Panel>

      <Panel title="Per-paper results" subtitle="Flagged papers are listed first">
        <ul className="divide-y divide-line">
          {[...papers]
            .sort((a, b) => {
              const ra = byPaper.get(a.id);
              const rb = byPaper.get(b.id);
              const fa = (ra?.retracted || ra?.parody ? 0 : 2) + (ra?.flags.length ? 1 : 0);
              const fb = (rb?.retracted || rb?.parody ? 0 : 2) + (rb?.flags.length ? 1 : 0);
              return fa - fb;
            })
            .map((paper) => {
              const result = byPaper.get(paper.id);
              const st = statusFor(Boolean(result), result);
              return (
                <li key={paper.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-fg">{paper.title}</p>
                    <p className="mt-1 text-[11px] text-muted">
                      {[paper.venue, paper.year, paper.url].filter(Boolean).join(" · ") || "No metadata"}
                    </p>
                    {result?.matchedDoi && (
                      <p className="mt-1 font-mono text-[11px] text-muted">DOI: {result.matchedDoi}</p>
                    )}
                    {result && result.flags.length > 0 && (
                      <p className="mt-1 text-[11px] text-acid">
                        {result.flags.map((f) => FLAG_LABELS[f] ?? f).join(" · ")}
                      </p>
                    )}
                  </div>
                  <Tag tone={st.tone}>{st.label}</Tag>
                </li>
              );
            })}
        </ul>
      </Panel>
    </div>
  );
}
