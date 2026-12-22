"use client";

import { useState } from "react";
import { draftStamp, type ProjectBundle } from "@/lib/schemas";
import { track } from "@/lib/analytics";
import { CITATION_STYLES, formatCitation, toBibtex, type CitationStyle } from "@/lib/citations";
import { Button, EmptyState, Markdown, MetaRow, Panel, Tag } from "@/components/ui";
import { SourceSheet, type SourceTarget } from "./SourceSheet";
import { RichDraftEditor } from "./RichDraftEditor";
import { statusLabel } from "./status";
import { Can } from "./role";
import { DraftConflictNotice } from "./DraftConflictNotice";
import { useEmbeddedFigures } from "./EmbeddedFigure";
import { HistoryPanel } from "./HistoryPanel";
import { useDraftSave } from "./useDraftSave";

export function ReviewTab({
  bundle,
  onRate,
  rating,
  onChanged,
}: {
  bundle: ProjectBundle;
  onRate: (rating: "helpful" | "not-helpful") => void;
  rating: boolean;
  onChanged: () => void;
}) {
  const { review, project, papers } = bundle;
  const [copied, setCopied] = useState(false);
  const [bibtexCopied, setBibtexCopied] = useState(false);
  const [source, setSource] = useState<SourceTarget | null>(null);
  const [style, setStyle] = useState<CitationStyle>("apa");
  const editor = useDraftSave(bundle.project.id, "review", onChanged);
  const [showHistory, setShowHistory] = useState(false);
  const { renderFigure } = useEmbeddedFigures({
    numberFrom: review?.markdown,
    figures: bundle.figures,
    projectId: bundle.project.id,
    dataset: bundle.dataset,
  });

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
          <Can role="editor">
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
          </Can>
          <Button size="sm" variant="ghost" onClick={copy}>
            {copied ? "Copied" : "Copy markdown"}
          </Button>
          <Can role="editor">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => (editor.editing ? editor.close() : editor.open(review))}
            >
              {editor.editing ? "Close editor" : "Edit draft"}
            </Button>
          </Can>
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={showHistory}
            onClick={() => setShowHistory((v) => !v)}
          >
            {showHistory ? "Close history" : "History"}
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

      {showHistory && (
        <HistoryPanel
          projectId={bundle.project.id}
          doc="review"
          current={review.markdown}
          stamp={draftStamp(review)}
          onRestored={onChanged}
        />
      )}

      <Panel
        title="Draft review"
        subtitle={
          review.editedAt
            ? `Edited by ${review.editedBy ?? "hand"} · ${new Date(review.editedAt).toLocaleString()} · click [n] to verify the source`
            : "Citation-backed · click [n] to verify the source"
        }
        action={review.editedAt ? <Tag tone="lilac">Edited</Tag> : undefined}
      >
        {editor.editing ? (
          <div className="space-y-3">
            <RichDraftEditor
              value={editor.draft}
              onChange={editor.setDraft}
              ariaLabel="Literature review draft"
              projectId={bundle.project.id}
              figures={bundle.figures}
              dataset={bundle.dataset}
              onFigureAdded={onChanged}
            />
            {editor.theirs && (
              <DraftConflictNotice
                onKeepMine={editor.keepMine}
                onLoadTheirs={editor.loadTheirs}
                saving={editor.saving}
              />
            )}
            {editor.error && <p className="text-xs text-ember" role="alert">{editor.error}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={editor.save} loading={editor.saving} disabled={Boolean(editor.theirs)}>
                Save draft
              </Button>
              <Button size="sm" variant="ghost" onClick={editor.close}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <article className="max-w-3xl">
            <Markdown markdown={review.markdown} onCitation={openCitation} renderFigure={renderFigure} />
          </article>
        )}
      </Panel>

      <Panel
        title="Sources"
        subtitle="Every citation links to the paper it came from"
        action={
          <label className="flex items-center gap-2 text-xs text-muted">
            <span className="label">Style</span>
            <select
              aria-label="Citation style"
              value={style}
              onChange={(e) => setStyle(e.target.value as CitationStyle)}
              className="h-8 border border-line bg-panel-2 px-2 text-xs text-fg focus:border-pink focus:outline-none"
            >
              {CITATION_STYLES.map((s) => (
                <option key={s} value={s}>
                  {s.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
        }
      >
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
                      {formatCitation(paper, style)}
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
