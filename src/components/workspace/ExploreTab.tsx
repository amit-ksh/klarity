"use client";

import { useMemo, useState } from "react";
import type { Paper, ProjectBundle } from "@/lib/schemas";
import { Button, Panel, Tag } from "@/components/ui";
import { Can, useCan } from "./role";

type ExplorePaper = Paper & { inLibrary: boolean };

const SOURCE_LABEL: Record<Paper["source"], string> = {
  openalex: "OpenAlex",
  arxiv: "arXiv",
  semanticscholar: "Semantic Scholar",
  imported: "Imported",
};

export function ExploreTab({
  bundle,
  onIngested,
  onApprove,
  approving,
}: {
  bundle: ProjectBundle;
  onIngested: () => void;
  onApprove: () => void;
  approving: boolean;
}) {
  const canEdit = useCan("editor");
  const { project } = bundle;
  const [query, setQuery] = useState(project.question);
  const [results, setResults] = useState<ExplorePaper[] | null>(null);
  const [source, setSource] = useState<string>("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [searching, setSearching] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const selectable = useMemo(
    () => (results ?? []).filter((p) => !p.inLibrary),
    [results],
  );
  const allSelected = selectable.length > 0 && selectable.every((p) => selected.has(p.id));
  const synthesized = project.status === "ready";

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    const q = query.trim();
    if (q.length < 2) {
      setError("Enter at least 2 characters to search.");
      return;
    }
    setSearching(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/explore?q=${encodeURIComponent(q)}&limit=20`);
      const data = (await res.json().catch(() => ({}))) as {
        papers?: ExplorePaper[];
        source?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Search failed");
      setResults(data.papers ?? []);
      setSource(data.source ?? "");
      setSelected(new Set());
    } catch (err) {
      setError((err as Error).message);
      setResults(null);
    } finally {
      setSearching(false);
    }
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(selectable.map((p) => p.id)));
  }

  async function ingest(toAdd: ExplorePaper[]) {
    const fresh = toAdd.filter((p) => !p.inLibrary);
    if (!fresh.length) return;
    setIngesting(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/explore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          papers: fresh.map((p) => ({
            id: p.id,
            source: p.source,
            title: p.title,
            abstract: p.abstract,
            year: p.year,
            authors: p.authors,
            venue: p.venue,
            url: p.url,
            citations: p.citations,
            topics: p.topics,
          })),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        added?: number;
        skipped?: number;
        overLimit?: number;
        papers?: { id: string }[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Could not add papers");
      const overLimit = data.overLimit ?? 0;
      const addedIds = new Set((overLimit ? (data.papers ?? []) : fresh).map((p) => p.id));
      setResults((prev) =>
        prev ? prev.map((p) => (addedIds.has(p.id) ? { ...p, inLibrary: true } : p)) : prev,
      );
      setSelected(new Set());
      const added = data.added ?? 0;
      const skipped = data.skipped ?? 0;
      setMessage(
        added > 0
          ? `Added ${added} paper${added === 1 ? "" : "s"} to the library — analysing now.${skipped ? ` ${skipped} duplicate${skipped === 1 ? "" : "s"} skipped.` : ""}${overLimit ? ` ${overLimit} left out: the library is full on the Free plan.` : ""}`
          : "Those papers are already in the library.",
      );
      onIngested();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIngesting(false);
    }
  }

  return (
    <div className="space-y-4">
      <Panel
        title="Explore literature"
        subtitle="Search OpenAlex, arXiv and Semantic Scholar, then add papers straight to this library"
        action={<Tag tone="pink">Manual search</Tag>}
      >
        <form onSubmit={search} className="flex flex-col gap-2 sm:flex-row">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Search papers</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. microplastics in soil ecosystems"
              className="h-10 w-full border border-line bg-panel-2 px-3 text-sm text-fg placeholder:text-muted focus:border-pink focus:outline-none"
            />
          </label>
          <Button type="submit" loading={searching} disabled={query.trim().length < 2}>
            Search literature
          </Button>
        </form>
        <p className="mt-2 text-[11px] leading-4 text-muted">
          Search any topic — narrower keywords usually return better matches. Selected papers are
          analysed with your research question and added to the library.
        </p>
        <p className="mt-1 text-[11px] leading-4 text-muted">
          Paper data from{" "}
          <a href="https://openalex.org" className="underline hover:text-fg" target="_blank" rel="noopener noreferrer">OpenAlex</a>,{" "}
          <a href="https://arxiv.org" className="underline hover:text-fg" target="_blank" rel="noopener noreferrer">arXiv</a> and{" "}
          <a href="https://www.semanticscholar.org/?utm_source=api" className="underline hover:text-fg" target="_blank" rel="noopener noreferrer">Semantic Scholar</a>.
          Thank you to arXiv for use of its open access interoperability.
        </p>
        {error && (
          <p className="mt-3 border border-ember/40 bg-ember/10 px-3 py-2 text-xs text-ember" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="mt-3 border border-mint/40 bg-mint/10 px-3 py-2 text-xs text-mint" role="status">
            {message}
          </p>
        )}
        {synthesized && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border border-acid/40 bg-acid/5 px-3 py-2">
            <p className="text-xs leading-5 text-muted">
              This project is already synthesised. New papers are analysed right away — re-run
              synthesis to fold them into the evidence graph, gaps and review.
            </p>
            <Can role="editor">
              <Button size="sm" variant="secondary" onClick={onApprove} loading={approving}>
                Re-run synthesis
              </Button>
            </Can>
          </div>
        )}
      </Panel>

      {results && (
        <Panel
          title="Search results"
          subtitle={`${results.length} paper${results.length === 1 ? "" : "s"}${source ? ` · ${source}` : ""} · ${results.filter((p) => p.inLibrary).length} already in library`}
          action={
            <Can role="editor">
              <div className="flex flex-wrap items-center gap-2">
                {selectable.length > 0 && (
                  <Button size="sm" variant="ghost" onClick={toggleAll}>
                    {allSelected ? "Clear selection" : "Select all"}
                  </Button>
                )}
                <Button
                  size="sm"
                  loading={ingesting}
                  disabled={selected.size === 0}
                  onClick={() => void ingest((results ?? []).filter((p) => selected.has(p.id)))}
                >
                  Add selected{selected.size ? ` (${selected.size})` : ""}
                </Button>
              </div>
            </Can>
          }
        >
          {results.length === 0 ? (
            <p className="py-4 text-sm text-muted">
              No papers matched “{query.trim()}”. Try broader or different keywords.
            </p>
          ) : (
            <div className="divide-y divide-line border-t border-line">
              {results.map((paper, i) => {
                const authors = `${paper.authors.slice(0, 3).join(", ")}${paper.authors.length > 3 ? " et al." : ""}`;
                const checked = selected.has(paper.id);
                return (
                  <div key={paper.id} className="flex items-start gap-3 py-4">
                    <input
                      type="checkbox"
                      aria-label={`Select ${paper.title}`}
                      checked={checked || paper.inLibrary}
                      disabled={paper.inLibrary || !canEdit}
                      onChange={() => toggle(paper.id)}
                      className="mt-1 h-3.5 w-3.5 shrink-0 accent-pink"
                    />
                    <span className="mono w-6 shrink-0 pt-0.5 text-muted">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {paper.inLibrary && <Tag tone="mint">In library</Tag>}
                        <Tag tone="outline">{paper.year ?? "n.d."}</Tag>
                        <Tag tone="neutral">{paper.citations} cites</Tag>
                        <Tag tone="outline">{SOURCE_LABEL[paper.source]}</Tag>
                      </div>
                      <p className="mt-1.5 text-sm font-medium leading-6 text-fg">{paper.title}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {authors || "Unknown authors"} · {paper.venue ?? "unknown venue"}
                      </p>
                      {paper.abstract && (
                        <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted">
                          {paper.abstract}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-3">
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
                        {canEdit && !paper.inLibrary && (
                          <button
                            type="button"
                            disabled={ingesting}
                            onClick={() => void ingest([paper])}
                            className="text-xs text-fg underline decoration-line underline-offset-2 transition-colors hover:text-pink disabled:opacity-40"
                          >
                            Add to library
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
