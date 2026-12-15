"use client";

import { useState } from "react";
import type { Paper, PaperInsight, ProjectBundle } from "@/lib/schemas";
import { Button, EmptyState, Panel, Progress, Tag, type TagTone } from "@/components/ui";
import { SourceSheet, type SourceTarget } from "./SourceSheet";
import { statusLabel } from "./status";

const strengthTone: Record<PaperInsight["claims"][number]["strength"], TagTone> = {
  strong: "mint",
  moderate: "acid",
  tentative: "lilac",
};

function PaperCard({
  paper,
  insight,
  index,
  analysisComplete,
  onVerify,
}: {
  paper: Paper;
  insight?: PaperInsight;
  index: number;
  analysisComplete: boolean;
  onVerify: (target: SourceTarget) => void;
}) {
  const [open, setOpen] = useState(paper.pinned);
  const authors = `${paper.authors.slice(0, 3).join(", ")}${paper.authors.length > 3 ? " et al." : ""}`;

  return (
    <div className="py-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start gap-3 text-left"
        aria-expanded={open}
      >
        <span className="mono w-6 shrink-0 pt-1">{String(index + 1).padStart(2, "0")}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            {paper.pinned && <Tag tone="pink">Pinned</Tag>}
            {paper.fromMonitor && <Tag tone="lilac">New</Tag>}
            {paper.hasFullText && <Tag tone="mint">Full text</Tag>}
            <Tag tone="outline">{paper.year ?? "n.d."}</Tag>
            <Tag tone="neutral">{paper.citations} cites</Tag>
            {insight && <Tag tone="outline">{insight.studyType}</Tag>}
          </span>
          <span className="mt-1.5 block text-sm font-medium leading-6 text-fg">{paper.title}</span>
          <span className="mt-1 block text-xs text-muted">
            {authors} · {paper.venue ?? "unknown venue"}
          </span>
        </span>
        <span className="mono shrink-0 pt-1">{insight ? insight.engine : "analysing…"}</span>
        <span aria-hidden className="shrink-0 pt-1 text-muted">
          {open ? "−" : "+"}
        </span>
      </button>

      {open && (
        <div className="mt-4 border-l border-line pl-4">
          {!insight ? (
            <p className="text-xs text-muted">
              {analysisComplete
                ? "Analysis failed for this paper — it is excluded from the evidence graph."
                : "The reviewer is still analysing this paper."}
            </p>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <p className="label mb-1">Objective</p>
                <p className="text-sm leading-6 text-muted">{insight.objective}</p>
              </div>
              <div>
                <p className="label mb-1">Methodology</p>
                <p className="text-sm leading-6 text-muted">{insight.methodology}</p>
              </div>
              <div>
                <p className="label mb-1">Findings</p>
                <ul className="ml-4 list-disc space-y-1 text-sm leading-6 text-muted">
                  {insight.findings.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="label mb-1">Limitations</p>
                {insight.limitations.length ? (
                  <ul className="ml-4 list-disc space-y-1 text-sm leading-6 text-muted">
                    {insight.limitations.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">None reported.</p>
                )}
              </div>
              <div className="sm:col-span-2">
                <p className="label mb-1.5">Atomic claims</p>
                <ul className="space-y-2">
                  {insight.claims.map((claim) => (
                    <li key={claim.id} className="flex items-start gap-2">
                      <Tag tone={strengthTone[claim.strength]}>{claim.strength}</Tag>
                      <span className="min-w-0 flex-1 text-sm leading-6 text-fg">{claim.text}</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          onVerify({
                            paper,
                            claim: claim.text,
                            engine: insight.engine,
                            excerpt: claim.sourceExcerpt,
                            page: claim.sourcePage,
                            fullText: insight.fullTextUsed,
                          })
                        }
                      >
                        Verify
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
              {insight.futureWork.length > 0 && (
                <div className="sm:col-span-2">
                  <p className="label mb-1">Future work</p>
                  <p className="text-sm leading-6 text-muted">{insight.futureWork.join(" ")}</p>
                </div>
              )}
              <div className="sm:col-span-2 flex flex-wrap items-center gap-3 border-t border-line pt-3">
                <Tag tone="neutral">sample: {insight.sampleSize ?? "n/a"}</Tag>
                <Tag tone="outline">analysed {new Date(insight.analyzedAt).toLocaleTimeString()}</Tag>
                {paper.url && (
                  <a
                    href={paper.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-pink hover:underline"
                  >
                    Open source ↗
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FullTextUpload({
  projectId,
  papers,
  onUploaded,
}: {
  projectId: string;
  papers: Paper[];
  onUploaded: () => void;
}) {
  const [paperId, setPaperId] = useState(
    papers.find((p) => !p.hasFullText)?.id ?? papers[0]?.id ?? "",
  );
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const withText = papers.filter((p) => p.hasFullText);

  async function upload() {
    if (!file || !paperId) return;
    setUploading(true);
    setError(null);
    const form = new FormData();
    form.set("paperId", paperId);
    form.set("file", file);
    try {
      const res = await fetch(`/api/projects/${projectId}/pdf`, { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      setFile(null);
      onUploaded();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <Panel
      title="Full-text PDFs"
      subtitle={`${withText.length} of ${papers.length} papers have full text`}
      action={<Tag tone="outline">Optional</Tag>}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label mb-1.5 block">Paper</span>
          <select
            value={paperId}
            onChange={(e) => setPaperId(e.target.value)}
            className="h-9 w-full border border-line bg-panel-2 px-2 text-xs text-fg focus:border-pink focus:outline-none"
          >
            {papers.map((paper) => (
              <option key={paper.id} value={paper.id}>
                {paper.title.slice(0, 70)}
                {paper.hasFullText ? " · full text" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label mb-1.5 block">PDF</span>
          <input
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-xs text-muted file:mr-2 file:border file:border-line file:bg-panel-2 file:px-2 file:py-1.5 file:text-xs file:text-fg"
          />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={upload} loading={uploading} disabled={!file || !paperId}>
          Upload &amp; re-analyse
        </Button>
        <p className="text-[11px] leading-4 text-muted">
          PDF up to 5 MB. Text is stored per page and the paper is re-analysed with page-level
          provenance.
        </p>
      </div>
      {error && (
        <p className="mt-2 border border-ember/40 bg-ember/10 px-2 py-1 text-xs text-ember" role="alert">
          {error}
        </p>
      )}
      {withText.length > 0 && (
        <p className="mt-2 text-[11px] leading-4 text-muted">
          Full text: {withText.map((p) => p.title.slice(0, 42)).join(" · ")}
        </p>
      )}
    </Panel>
  );
}

export function LibraryTab({
  bundle,
  onApprove,
  approving,
  onUploaded,
}: {
  bundle: ProjectBundle;
  onApprove: () => void;
  approving: boolean;
  onUploaded: () => void;
}) {
  const { project, papers, insights, progress } = bundle;
  const [source, setSource] = useState<SourceTarget | null>(null);

  if (!papers.length) {
    return (
      <EmptyState
        title={project.status === "failed" ? "Discovery failed" : "Discovering literature"}
        description={
          project.error ??
          "The pipeline is searching OpenAlex and arXiv for papers that answer your question."
        }
      />
    );
  }

  return (
    <>
      <div className="space-y-4">
        {project.status === "awaiting-approval" && (
        <div className="flex flex-wrap items-center justify-between gap-4 border border-acid/40 bg-acid/5 px-4 py-3">
          <div>
            <p className="text-sm font-medium text-fg">The library is ready for your approval.</p>
            <p className="mt-0.5 text-xs text-muted">
              Review the papers and their claims. Synthesis (graph, gaps, review) starts when you
              approve.
            </p>
          </div>
          <Button onClick={onApprove} loading={approving}>
            Approve library
          </Button>
        </div>
      )}

      <FullTextUpload projectId={project.id} papers={papers} onUploaded={onUploaded} />

      <Panel
        title="Library"
        subtitle={`${papers.length} papers · ${Object.keys(insights).length} analysed`}
        action={<Tag tone="outline">{statusLabel[project.status]}</Tag>}
      >
        <Progress
          value={progress.analyzed}
          max={progress.total || papers.length}
          label="Analysis progress"
          tone={progress.analyzed >= progress.total ? "mint" : "pink"}
        />
        <div className="mt-4 divide-y divide-line border-t border-line">
          {papers.map((paper, i) => (
            <PaperCard
              key={paper.id}
              paper={paper}
              insight={insights[paper.id]}
              index={i}
              analysisComplete={progress.analyzed >= (progress.total || papers.length)}
              onVerify={setSource}
            />
          ))}
        </div>
      </Panel>
      </div>
      <SourceSheet target={source} onClose={() => setSource(null)} />
    </>
  );
}
