"use client";

import { useState } from "react";
import type { ProjectBundle } from "@/lib/schemas";
import { toBibtex } from "@/lib/citations";
import { Button, EmptyState, Markdown, MetaRow, Panel, Tag } from "@/components/ui";
import { SourceSheet, type SourceTarget } from "./SourceSheet";
import { FigureView } from "./FigureView";

export function PaperTab({
  bundle,
  onWrite,
  writing,
}: {
  bundle: ProjectBundle;
  onWrite: () => void;
  writing: boolean;
}) {
  const { manuscript, review, papers, insights, dataset } = bundle;
  const [copied, setCopied] = useState(false);
  const [bibtexCopied, setBibtexCopied] = useState(false);
  const [source, setSource] = useState<SourceTarget | null>(null);

  if (!review) {
    return (
      <EmptyState
        title="Write the literature review first"
        description="The full paper uses the review, evidence graph, gaps and research memory as its backbone."
      />
    );
  }

  const refs =
    review.references && review.references.length
      ? review.references
      : papers.map((p, i) => ({ n: i + 1, paperId: p.id }));
  const byId = new Map(papers.map((p) => [p.id, p]));

  function openCitation(n: number) {
    const ref = refs.find((r) => r.n === n);
    const paper = ref ? byId.get(ref.paperId) : papers[n - 1];
    if (!paper) return;
    const insight = insights[paper.id];
    const claim = insight?.claims.find((c) => c.sourceExcerpt);
    setSource({
      paper,
      citationNumber: n,
      engine: manuscript?.engine,
      excerpt: claim?.sourceExcerpt ?? null,
      page: claim?.sourcePage ?? null,
      fullText: insight?.fullTextUsed ?? false,
    });
  }

  async function copy() {
    if (!manuscript) return;
    try {
      await navigator.clipboard.writeText(manuscript.markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      setCopied(false);
    }
  }

  async function copyBibtex() {
    try {
      await navigator.clipboard.writeText(toBibtex(papers));
      setBibtexCopied(true);
      window.setTimeout(() => setBibtexCopied(false), 2_000);
    } catch {
      setBibtexCopied(false);
    }
  }

  if (!manuscript) {
    return (
      <EmptyState
        title="No full manuscript yet"
        description="Draft a complete paper from the review, evidence graph, gaps, research memory and dataset. You still need to add your own interpretation and final data analysis."
        action={
          <Button onClick={onWrite} loading={writing}>
            Draft full paper
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-line bg-panel px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Tag tone="mint">Full paper draft</Tag>
          <Tag tone="outline">{manuscript.engine}</Tag>
          {dataset && <Tag tone="pink">Dataset · {dataset.rows} rows</Tag>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={copy}>
            {copied ? "Copied" : "Copy markdown"}
          </Button>
          <Button size="sm" variant="ghost" onClick={copyBibtex}>
            {bibtexCopied ? "Copied BibTeX" : "Copy BibTeX"}
          </Button>
          <Button size="sm" variant="ghost" onClick={onWrite} loading={writing}>
            Regenerate
          </Button>
        </div>
      </div>

      <MetaRow
        items={[
          { label: "Sections", value: "Abstract → Conclusion" },
          { label: "References", value: papers.length },
          { label: "Dataset", value: dataset ? dataset.filename : "none" },
          { label: "Written", value: new Date(manuscript.createdAt).toLocaleTimeString() },
        ]}
      />

      <Panel
        title="Manuscript draft"
        subtitle="AI draft · click [n] to verify the source · add your own data and interpretation"
      >
        <article className="max-w-3xl">
          <Markdown markdown={manuscript.markdown} onCitation={openCitation} />
        </article>
      </Panel>

      {bundle.figures.length > 0 && (
        <Panel
          title="Figures"
          subtitle="Numbered in the manuscript's Figures section · edit them in the Figures tab"
        >
          <div className="space-y-5">
            {bundle.figures.map((figure, i) => (
              <figure key={figure.id} className="space-y-2">
                <div className="rounded-[2px] border border-line bg-panel-2/40 p-4">
                  <FigureView figure={figure} projectId={bundle.project.id} dataset={dataset} />
                </div>
                <figcaption className="text-xs leading-5 text-muted">
                  <span className="font-medium text-fg">Figure {i + 1}.</span> {figure.title}
                  {figure.caption ? ` — ${figure.caption}` : ""}
                </figcaption>
              </figure>
            ))}
          </div>
        </Panel>
      )}

      {!dataset && (
        <p className="border border-line bg-panel px-4 py-3 text-xs leading-5 text-muted">
          No dataset uploaded. Add a CSV in the **Data** tab to populate the Methods and Results
          sections with descriptive statistics.
        </p>
      )}

      <SourceSheet target={source} onClose={() => setSource(null)} />
    </div>
  );
}
