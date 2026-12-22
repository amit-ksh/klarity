"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { draftStamp, type ProjectBundle } from "@/lib/schemas";
import { plainCitations, resolveReferences, styleDraft } from "@/lib/citation-style";
import { toBibtex } from "@/lib/citations";
import { preflightChecks, preflightSummary, type PreflightStatus } from "@/lib/preflight";
import { suggestVenues } from "@/lib/venues";
import { Button, EmptyState, Markdown, MetaRow, Panel, Tag } from "@/components/ui";
import { SourceSheet, type SourceTarget } from "./SourceSheet";
import { FigureView } from "./FigureView";
import { RichDraftEditor } from "./RichDraftEditor";
import { Can } from "./role";
import type { ExportFormat } from "./exportDraft";
import { DraftConflictNotice } from "./DraftConflictNotice";
import { useEmbeddedFigures } from "./EmbeddedFigure";
import { HistoryPanel } from "./HistoryPanel";
import { useLivePeek } from "./useLivePeek";
import { StyleSelect } from "./StyleSelect";
import { useDraftSave } from "./useDraftSave";

// Loaded on demand: solo projects never need the collaboration code.
const LiveEditor = dynamic(() => import("./LiveEditor").then((m) => m.LiveEditor), { ssr: false });

const TEMPLATES: { label: string; file: string }[] = [
  { label: "IMRaD manuscript", file: "imrad.md" },
  { label: "Thesis chapter", file: "thesis-chapter.md" },
  { label: "Research proposal", file: "proposal.md" },
  { label: "Grant application", file: "grant.md" },
  { label: "Systematic review (PRISMA)", file: "systematic-review.md" },
];

const PREFLIGHT_ICON: Record<PreflightStatus, { mark: string; tone: "mint" | "acid" | "ember"; label: string }> = {
  pass: { mark: "✓", tone: "mint", label: "Pass" },
  warn: { mark: "!", tone: "acid", label: "Check" },
  fail: { mark: "✕", tone: "ember", label: "Fix" },
};

const EXPORTS: { format: ExportFormat; label: string }[] = [
  { format: "docx", label: "DOCX" },
  { format: "pdf", label: "PDF" },
  { format: "tex", label: "LaTeX" },
  { format: "md", label: "Markdown" },
  { format: "jats", label: "JATS XML" },
];

function SubmissionPanel({ bundle }: { bundle: ProjectBundle }) {
  const venues = suggestVenues(bundle.papers);
  const checks = preflightChecks(bundle);
  const summary = preflightSummary(checks);
  return (
    <Panel
      title="Submission & templates"
      subtitle="Venues suggested from your library · manuscript templates · automated pre-submission checks"
    >
      <div className="space-y-5">
        <div>
          <p className="label mb-2">Suggested venues</p>
          {venues.length === 0 ? (
            <p className="text-xs text-muted">Not enough venue metadata in the library yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {venues.map((v) => (
                <li key={v.venue} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                  <span className="font-medium text-fg">{v.venue}</span>
                  <span className="font-mono text-muted">
                    {v.papers} paper{v.papers === 1 ? "" : "s"} · avg {Math.round(v.avgCitations)} cites
                    {v.latestYear ? ` · latest ${v.latestYear}` : ""} · fit {v.score}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11px] leading-4 text-muted">
            Heuristic: venues already publishing this literature, weighted by frequency, citation impact
            and recency. Check scope and author guidelines before submitting.
          </p>
        </div>

        <div>
          <p className="label mb-2">Templates</p>
          <div className="flex flex-wrap gap-2">
            {TEMPLATES.map((t) => (
              <a
                key={t.file}
                href={`/templates/${t.file}`}
                download
                className="inline-flex h-8 items-center border border-line bg-panel-2 px-2.5 text-xs text-fg transition-colors hover:border-pink"
              >
                {t.label}
              </a>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="label">Pre-submission checks</p>
            <div className="flex flex-wrap gap-2">
              <Tag tone="mint">{summary.pass} pass</Tag>
              <Tag tone="acid">{summary.warn} check</Tag>
              <Tag tone="ember">{summary.fail} fix</Tag>
            </div>
          </div>
          <ul className="divide-y divide-line" aria-label="Pre-submission checks">
            {checks.map((c) => {
              const meta = PREFLIGHT_ICON[c.status];
              return (
                <li key={c.id} className="flex items-start gap-3 py-2 text-xs leading-5">
                  <span
                    aria-label={meta.label}
                    className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center border text-[10px] ${
                      c.status === "pass"
                        ? "border-mint/50 text-mint"
                        : c.status === "warn"
                          ? "border-acid/50 text-acid"
                          : "border-ember/50 text-ember"
                    }`}
                  >
                    {meta.mark}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-medium text-fg">{c.label}</span>
                    <span className="block text-muted">{c.detail}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[11px] leading-4 text-muted">
            Automated checks run live on the current project data. Retraction checks come from the
            Integrity tab; always verify citations and journal requirements yourself.
          </p>
        </div>

        <div>
          <p className="label mb-2">Manual checklist</p>
          <ul className="ml-4 list-disc space-y-1 text-xs leading-5 text-muted">
            <li>Research question answered in the Abstract and Conclusion.</li>
            <li>Every citation [n] verified against its source.</li>
            <li>Figures and tables numbered, captioned and referenced in the text.</li>
            <li>Statistics reported with n, effect size and p-value where applicable.</li>
            <li>Limitations stated; no causal claims from observational data.</li>
            <li>Journal-specific citation style and word limit checked.</li>
            <li>Data availability, funding and conflict-of-interest statements added.</li>
          </ul>
        </div>
      </div>
    </Panel>
  );
}

export function PaperTab({
  bundle,
  onWrite,
  writing,
  onChanged,
}: {
  bundle: ProjectBundle;
  onWrite: () => void;
  writing: boolean;
  onChanged: () => void;
}) {
  const { manuscript, review, papers, insights, dataset } = bundle;
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);

  async function runExport(format: ExportFormat) {
    if (!manuscript) return;
    setExporting(format);
    setExportNote(null);
    try {
      const { exportDraft } = await import("./exportDraft");
      const failed = await exportDraft({
        projectId: bundle.project.id,
        format,
        markdown: manuscript.markdown,
        figures: bundle.figures,
        dataset: bundle.dataset,
      });
      if (failed.length) {
        setExportNote(`Exported, but these figures could not be drawn: ${failed.join(", ")}. Check them in the Figures tab.`);
      }
    } catch (e) {
      setExportNote((e as Error).message);
    } finally {
      setExporting(null);
    }
  }
  const [bibtexCopied, setBibtexCopied] = useState(false);
  const [source, setSource] = useState<SourceTarget | null>(null);
  const editor = useDraftSave(bundle.project.id, "manuscript", onChanged);
  const [showHistory, setShowHistory] = useState(false);
  // With a team, everyone edits the same live text. Alone, saving stays in your hands.
  const team = bundle.members.length > 1;
  const [live, setLive] = useState(false);
  const editors = useLivePeek(bundle.project.id, "manuscript", team && !live && Boolean(manuscript), onChanged);
  const { renderFigure, labels } = useEmbeddedFigures({
    numberFrom: manuscript?.markdown,
    figures: bundle.figures,
    projectId: bundle.project.id,
    dataset: bundle.dataset,
  });

  const unplaced = bundle.figures.filter((f) => !labels.has(f.id));

  if (!review) {
    return (
      <EmptyState
        title="Write the literature review first"
        description="The full paper uses the review, evidence graph, gaps and research memory as its backbone."
      />
    );
  }

  const refs = resolveReferences(manuscript?.markdown ?? "", manuscript?.references ?? review.references, papers);
  const styled = manuscript && styleDraft(manuscript.markdown, refs, papers, bundle.project.citationStyle).markdown;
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
    if (!styled) return;
    try {
      await navigator.clipboard.writeText(plainCitations(styled));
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
          <Can role="editor">
            <Button onClick={onWrite} loading={writing}>
              Draft full paper
            </Button>
          </Can>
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
          <StyleSelect project={bundle.project} onChanged={onChanged} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {EXPORTS.map(({ format, label }) => (
            <button
              key={format}
              type="button"
              disabled={exporting !== null}
              onClick={() => runExport(format)}
              className="inline-flex h-8 items-center border border-line bg-panel-2 px-3 text-xs text-fg transition-colors hover:border-pink disabled:opacity-50"
            >
              {exporting === format ? "Preparing…" : `Export ${label}`}
            </button>
          ))}
          <a
            href={`/api/projects/${bundle.project.id}/export?format=bib`}
            className="inline-flex h-8 items-center border border-line bg-panel-2 px-3 text-xs text-fg transition-colors hover:border-pink"
          >
            Export BibTeX
          </a>
          <a
            href={`/api/projects/${bundle.project.id}/export?format=ris`}
            className="inline-flex h-8 items-center border border-line bg-panel-2 px-3 text-xs text-fg transition-colors hover:border-pink"
          >
            Export RIS
          </a>
          <Button size="sm" variant="secondary" onClick={copy}>
            {copied ? "Copied" : "Copy markdown"}
          </Button>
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
          <Can role="editor">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => (team ? setLive(true) : editor.editing ? editor.close() : editor.open(manuscript))}
            disabled={live}
            >
              {editor.editing ? "Close editor" : "Edit draft"}
            </Button>
            <Button size="sm" variant="ghost" onClick={onWrite} loading={writing}>
              Regenerate
            </Button>
          </Can>
        </div>
      </div>

      {exportNote && (
        <p className="border border-ember/40 bg-ember/10 px-4 py-2 text-xs text-ember" role="alert">
          {exportNote}
        </p>
      )}

      <p className="border border-line bg-panel px-4 py-2.5 text-[11px] leading-4 text-muted">
        Publication formats: most journals accept Word (.docx) or LaTeX (.tex) source with a PDF and
        references in BibTeX/RIS; JATS XML suits journals that require structured XML. Exports use a
        standard manuscript format — 12 pt Times, double-spaced, 1-inch margins, page numbers (and
        line numbers in LaTeX). Figures and tables in the text are included; LaTeX, Markdown and JATS
        exports with pictures come as a zip.
      </p>

      <MetaRow
        items={[
          { label: "Sections", value: "Abstract → Conclusion" },
          { label: "References", value: papers.length },
          { label: "Dataset", value: dataset ? dataset.filename : "none" },
          { label: "Written", value: new Date(manuscript.createdAt).toLocaleTimeString() },
        ]}
      />

      {showHistory && (
        <HistoryPanel
          projectId={bundle.project.id}
          doc="manuscript"
          current={manuscript.markdown}
          stamp={draftStamp(manuscript)}
          onRestored={onChanged}
        />
      )}

      <Panel
        title="Manuscript draft"
        subtitle={
          manuscript.editedAt
            ? `Edited by ${manuscript.editedBy ?? "hand"} · ${new Date(manuscript.editedAt).toLocaleString()} · click [n] to verify the source`
            : "AI draft · click [n] to verify the source · add your own data and interpretation"
        }
        action={manuscript.editedAt ? <Tag tone="lilac">Edited</Tag> : undefined}
      >
        {live ? (
          <LiveEditor
            projectId={bundle.project.id}
            kind="manuscript"
            ariaLabel="Manuscript draft"
            figures={bundle.figures}
            dataset={bundle.dataset}
            onFigureAdded={onChanged}
            onDone={() => {
              setLive(false);
              onChanged();
            }}
          />
        ) : editor.editing ? (
          <div className="space-y-3">
            <RichDraftEditor
              value={editor.draft}
              onChange={editor.setDraft}
              ariaLabel="Manuscript draft"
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
              <span className="text-[11px] text-muted">
                Regenerating replaces the draft. Your edits stay in the history.
              </span>
            </div>
          </div>
        ) : (
          <article className="max-w-3xl">
            {editors.length > 0 && (
              <p className="mb-4 border border-mint/40 bg-mint/10 px-3 py-2 text-xs text-fg" role="status">
                {editors.join(", ")} {editors.length === 1 ? "is" : "are"} editing this draft now.
              </p>
            )}
            <Markdown markdown={styled ?? ""} onCitation={openCitation} renderFigure={renderFigure} />
          </article>
        )}
      </Panel>

      {unplaced.length > 0 && (
        <Panel
          title="Not in the text yet"
          subtitle="Exports leave these out. Use Edit draft, then Insert, to place them."
        >
          <div className="space-y-5">
            {unplaced.map((figure) => (
              <figure key={figure.id} className="space-y-2">
                <div className="rounded-[2px] border border-line bg-panel-2/40 p-4">
                  <FigureView figure={figure} projectId={bundle.project.id} dataset={dataset} />
                </div>
                <figcaption className="text-xs leading-5 text-muted">
                  <span className="font-medium text-fg">{figure.title}</span>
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

      <SubmissionPanel bundle={bundle} />

      <SourceSheet target={source} onClose={() => setSource(null)} />
    </div>
  );
}
