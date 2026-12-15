"use client";

import { useState } from "react";
import type { ProjectBundle } from "@/lib/schemas";
import { track } from "@/lib/analytics";
import { toBibtex } from "@/lib/citations";
import { Button, EmptyState, Markdown, MetaRow, Panel, Tag } from "@/components/ui";
import { SourceSheet, type SourceTarget } from "./SourceSheet";
import { statusLabel } from "./status";

export function ReviewTab({
  bundle,
  onRate,
  rating,
}: {
  bundle: ProjectBundle;
  onRate: (rating: "helpful" | "not-helpful") => void;
  rating: boolean;
}) {
  const { review, project, papers } = bundle;
  const [copied, setCopied] = useState(false);
  const [bibtexCopied, setBibtexCopied] = useState(false);
  const [source, setSource] = useState<SourceTarget | null>(null);

  if (!review) {
    return (
      <EmptyState
        title="No review draft yet"
        description={
          project.status === "awaiting-approval"
            ? "Approve the library to write the citation-backed review."
            : `The review is written after the evidence graph and gaps. Current status: ${statusLabel[project.status]}.`
        }
      />
    );
  }

  const byId = new Map(papers.map((p) => [p.id, p]));
  const refs =
    review.references && review.references.length
      ? review.references
      : papers.map((p, i) => ({ n: i + 1, paperId: p.id }));

  function openCitation(n: number) {
    const ref = refs.find((r) => r.n === n);
    const paper = ref ? byId.get(ref.paperId) : papers[n - 1];
    if (paper) setSource({ paper, citationNumber: n, engine: review?.engine });
  }

  async function copy() {
    if (!review) return;
    try {
      await navigator.clipboard.writeText(review.markdown);
      track("review_copied", { variant: review.variant });
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      setCopied(false);
    }
  }

  async function copyBibtex() {
    try {
      await navigator.clipboard.writeText(toBibtex(papers));
      track("bibtex_copied", { count: papers.length });
      setBibtexCopied(true);
      window.setTimeout(() => setBibtexCopied(false), 2_000);
    } catch {
      setBibtexCopied(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-line bg-panel px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Tag tone={review.variant === "thematic" ? "mint" : "pink"}>{review.variant}</Tag>
          <Tag tone="outline">{review.engine}</Tag>
          <Tag tone={review.coverage >= 0.6 ? "mint" : review.coverage >= 0.3 ? "acid" : "ember"}>
            coverage {(review.coverage * 100).toFixed(0)}%
          </Tag>
          {review.rating && (
            <Tag tone={review.rating === "helpful" ? "mint" : "ember"}>{review.rating}</Tag>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={review.rating === "helpful" ? "primary" : "secondary"}
            onClick={() => onRate("helpful")}
            loading={rating}
          >
            Helpful
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onRate("not-helpful")}
            loading={rating}
          >
            Not helpful
          </Button>
          <Button size="sm" variant="ghost" onClick={copy}>
            {copied ? "Copied" : "Copy markdown"}
          </Button>
          <Button size="sm" variant="ghost" onClick={copyBibtex}>
            {bibtexCopied ? "Copied BibTeX" : "Copy BibTeX"}
          </Button>
        </div>
      </div>

      <MetaRow
        items={[
          { label: "Variant", value: review.variant },
          { label: "Citations", value: `${review.citedPaperIds.length} papers` },
          { label: "Written", value: new Date(review.writtenAt).toLocaleTimeString() },
          { label: "Engine", value: review.engine },
        ]}
      />

      <Panel title="Draft review" subtitle="Citation-backed · click [n] to verify the source">
        <article className="max-w-3xl">
          <Markdown markdown={review.markdown} onCitation={openCitation} />
        </article>
      </Panel>

      <Panel title="Sources" subtitle="Every citation links to the paper it came from">
        {refs.length === 0 ? (
          <p className="text-sm text-muted">No references recorded.</p>
        ) : (
          <ul className="divide-y divide-line">
            {refs.map(({ n, paperId }) => {
              const paper = byId.get(paperId);
              if (!paper) return null;
              return (
                <li key={`${n}-${paperId}`} className="flex items-start gap-3 py-2 first:pt-0 last:pb-0">
                  <span className="mono w-7 shrink-0 pt-0.5">[{n}]</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-6 text-fg">{paper.title}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {paper.authors.slice(0, 3).join(", ")}
                      {paper.authors.length > 3 ? " et al." : ""} · {paper.year ?? "n.d."} ·{" "}
                      {paper.venue ?? "unknown venue"}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setSource({ paper, citationNumber: n, engine: review.engine })
                    }
                  >
                    Verify
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <SourceSheet target={source} onClose={() => setSource(null)} />
    </div>
  );
}
