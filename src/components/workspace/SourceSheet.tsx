"use client";

import { useEffect, useState } from "react";
import type { Paper } from "@/lib/schemas";
import { toApa, toBibtex } from "@/lib/citations";
import { Button, Tag } from "@/components/ui";

export type SourceTarget = {
  paper: Paper;
  /** the fact / claim being verified */
  claim?: string;
  /** the graph evidence text, when the claim came from the evidence graph */
  evidence?: string;
  /** verbatim excerpt from the uploaded full text, when available */
  excerpt?: string | null;
  /** 1-indexed page in the uploaded PDF */
  page?: number | null;
  /** whether the excerpt comes from full text rather than the abstract */
  fullText?: boolean;
  engine?: string;
  /** review citation number, when opened from a [n] citation */
  citationNumber?: number;
};

const STOP = new Set(
  "a an the of in on for to and or with by from at as is are was were be how what which why does do can into via using about between this that these those it its their our we they".split(
    " ",
  ),
);

function words(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

function sentences(text: string) {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z(])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 30);
}

/** Find the abstract sentence(s) most relevant to the claim. */
function bestExcerpt(abstract: string, query: string) {
  const parts = sentences(abstract);
  if (!parts.length) return abstract.slice(0, 420);
  const q = new Set(words(query));
  if (!q.size) return parts.slice(0, 2).join(" ");
  const scored = parts
    .map((sentence, index) => {
      const overlap = words(sentence).filter((w) => q.has(w)).length;
      return { sentence, index, overlap };
    })
    .sort((a, b) => b.overlap - a.overlap);
  const best = scored.filter((s) => s.overlap > 0).slice(0, 2);
  if (!best.length) return parts.slice(0, 2).join(" ");
  return best
    .sort((a, b) => a.index - b.index)
    .map((s) => s.sentence)
    .join(" ");
}

export function SourceSheet({ target, onClose }: { target: SourceTarget | null; onClose: () => void }) {
  const [copied, setCopied] = useState<"apa" | "bibtex" | null>(null);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [target, onClose]);

  useEffect(() => setCopied(null), [target]);

  if (!target) return null;
  const { paper, claim, evidence, engine, citationNumber, excerpt: providedExcerpt, page, fullText } = target;
  const fact = claim ?? evidence ?? "";
  const excerpt = providedExcerpt ?? bestExcerpt(paper.abstract, fact || paper.title);
  const sourceLabel = fullText
    ? page
      ? `Taken from full text · page ${page}`
      : "Taken from full text"
    : "Taken from the abstract";
  const authors = `${paper.authors.slice(0, 4).join(", ")}${paper.authors.length > 4 ? " et al." : ""}`;

  async function copy(kind: "apa" | "bibtex") {
    const text = kind === "apa" ? toApa(paper) : toBibtex([paper]);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 2_000);
    } catch {
      setCopied(null);
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-ink/70 backdrop-blur-sm" aria-hidden onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="source-sheet-title"
        className="fixed right-0 top-0 z-50 flex h-full w-full max-w-[460px] flex-col border-l border-line bg-panel"
      >
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <p className="label">Provenance</p>
            <h2 id="source-sheet-title" className="mt-0.5 text-xl font-medium tracking-tight">
              Source document
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close source sheet"
            className="flex h-8 w-8 items-center justify-center text-lg text-muted transition-colors hover:bg-panel-2 hover:text-fg"
          >
            ×
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5">
          {citationNumber != null && <Tag tone="pink">Reference [{citationNumber}]</Tag>}

          {fact && (
            <section>
              <p className="label mb-1.5">Fact / claim</p>
              <p className="text-sm leading-6 text-fg">{fact}</p>
            </section>
          )}

          <section>
            <p className="label mb-1.5">Paper</p>
            <h3 className="text-sm font-medium leading-6 text-fg">{paper.title}</h3>
            <p className="mt-1 text-xs leading-5 text-muted">
              {authors || "Unknown authors"} · {paper.year ?? "n.d."} · {paper.venue ?? "unknown venue"}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Tag tone="outline">{paper.source}</Tag>
              <Tag tone="neutral">{paper.citations} citations</Tag>
              {engine && <Tag tone={engine === "llm" ? "mint" : "acid"}>{engine}</Tag>}
            </div>
          </section>

          <section>
            <p className="label mb-1.5">{sourceLabel}</p>
            <blockquote className="border-l-2 border-pink bg-panel-2 px-3 py-2 text-sm leading-6 text-muted">
              {excerpt}
            </blockquote>
            <p className="mt-2 text-[11px] leading-4 text-muted">
              {fullText
                ? "Page-level excerpt extracted from the uploaded PDF."
                : "This is the exact abstract excerpt the claim was extracted from. Upload the PDF to get page-level provenance."}
            </p>
          </section>

          {paper.url && (
            <a
              href={paper.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center border border-line bg-panel-2 px-3 text-xs text-fg transition-colors hover:border-pink"
            >
              Open source ↗
            </a>
          )}
        </div>

        <footer className="flex shrink-0 gap-2 border-t border-line p-4">
          <Button size="sm" variant="secondary" onClick={() => copy("apa")}>
            {copied === "apa" ? "Copied APA" : "Copy APA"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => copy("bibtex")}>
            {copied === "bibtex" ? "Copied BibTeX" : "Copy BibTeX"}
          </Button>
        </footer>
      </aside>
    </>
  );
}
