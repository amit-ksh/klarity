"use client";

import { useEffect, useState } from "react";
import type { Annotation, Paper } from "@/lib/schemas";
import { Button, Panel, Tag } from "@/components/ui";
import { Can, useCan } from "./role";

export function FullTextReader({
  projectId,
  paper,
  annotations,
  viewerId,
  onChanged,
  onClose,
}: {
  projectId: string;
  paper: Paper;
  annotations: Annotation[];
  viewerId: string | null;
  onChanged: () => void;
  onClose: () => void;
}) {
  const canEdit = useCan("editor");
  const [pages, setPages] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [notePage, setNotePage] = useState<number | null>(null);
  const [quote, setQuote] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}/papers/${paper.id}/fulltext`);
        const data = (await res.json().catch(() => ({}))) as { pages?: string[]; error?: string };
        if (!res.ok) throw new Error(data.error ?? "Could not load full text");
        if (!cancelled) setPages(data.pages ?? []);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, paper.id]);

  const paperAnnotations = annotations.filter((a) => a.paperId === paper.id);
  const q = query.trim().toLowerCase();

  async function addAnnotation(page: number) {
    if (!note.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/annotations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paperId: paper.id, page, quote: quote.trim(), note: note.trim() }),
      });
      if (res.ok) {
        setNote("");
        setQuote("");
        setNotePage(null);
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  }

  async function removeAnnotation(id: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/annotations/${id}`, { method: "DELETE" });
      if (res.ok) onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title={`Full text · ${paper.title.slice(0, 80)}`}
      subtitle={`${paper.fullTextPages} pages · ${paperAnnotations.length} annotation${paperAnnotations.length === 1 ? "" : "s"}`}
      action={
        <button type="button" onClick={onClose} className="text-xs text-muted hover:text-fg">
          Close
        </button>
      }
    >
      {error ? (
        <p className="border border-ember/40 bg-ember/10 px-3 py-2 text-xs text-ember">{error}</p>
      ) : !pages ? (
        <p className="text-xs text-muted">Loading full text…</p>
      ) : (
        <div className="space-y-4">
          <input
            className="h-9 w-full border border-line bg-panel-2 px-2 text-xs text-fg placeholder:text-muted focus:border-pink focus:outline-none"
            placeholder="Search within the full text…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search full text"
          />

          {paperAnnotations.length > 0 && (
            <div className="space-y-2">
              <p className="label">Annotations</p>
              <ul className="space-y-2">
                {paperAnnotations.map((a) => (
                  <li key={a.id} className="border border-line bg-panel-2/50 p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex items-center gap-2 text-muted">
                        <Tag tone="lilac">Page {a.page}</Tag>
                        {a.authorName}
                      </span>
                      {(canEdit || a.authorId === viewerId) && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => removeAnnotation(a.id)}
                          className="text-muted hover:text-ember"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                    {a.quote ? (
                      <p className="mt-2 border-l-2 border-pink/60 pl-2 italic text-muted">“{a.quote}”</p>
                    ) : null}
                    <p className="mt-2 leading-5 text-fg">{a.note}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="max-h-[520px] space-y-3 overflow-y-auto pr-1">
            {pages.map((text, i) => {
              const page = i + 1;
              const matches = q ? text.toLowerCase().includes(q) : true;
              if (!matches) return null;
              return (
                <div key={page} className="border border-line bg-panel-2/30 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="mono text-[11px] text-muted">Page {page}</span>
                    <Can role="commenter">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setNotePage(notePage === page ? null : page);
                          setQuote(q && text.toLowerCase().includes(q) ? query.trim() : "");
                        }}
                      >
                        {notePage === page ? "Cancel" : "Add note"}
                      </Button>
                    </Can>
                  </div>
                  <p className="whitespace-pre-wrap text-xs leading-6 text-muted">{text}</p>
                  {notePage === page && (
                    <div className="mt-3 space-y-2 border-t border-line pt-3">
                      <input
                        className="h-8 w-full border border-line bg-panel-2 px-2 text-xs text-fg placeholder:text-muted focus:border-pink focus:outline-none"
                        placeholder="Quote (optional)"
                        value={quote}
                        onChange={(e) => setQuote(e.target.value)}
                      />
                      <textarea
                        rows={2}
                        className="w-full border border-line bg-panel-2 p-2 text-xs text-fg placeholder:text-muted focus:border-pink focus:outline-none"
                        placeholder="Your note on this page…"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      />
                      <Button size="sm" loading={busy} onClick={() => addAnnotation(page)}>
                        Save annotation
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
            {q && pages.every((t) => !t.toLowerCase().includes(q)) ? (
              <p className="text-xs text-muted">No pages match “{query}”.</p>
            ) : null}
          </div>
        </div>
      )}
    </Panel>
  );
}
