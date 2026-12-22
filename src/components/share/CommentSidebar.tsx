"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { figureHeading } from "@/lib/embeds";
import type { CommentTarget, Figure, SharedComment } from "@/lib/schemas";
import { Button, Tag } from "@/components/ui";

export type Composer = { target: CommentTarget; targetId: string | null; quote: string | null; parent?: SharedComment };

export type CommentSidebarHandle = { focusComposer: () => void };

/** Remembered on this device and shared with the draft editor. */
export const NAME_KEY = "klarity.share.name";

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });

export function targetName(
  target: CommentTarget,
  targetId: string | null,
  figures: Figure[],
  labels: Map<string, string>,
) {
  if (target === "figure") {
    return labels.get(targetId ?? "") ?? figures.find((f) => f.id === targetId)?.title ?? "Figure";
  }
  if (target === "review") return "Review";
  if (target === "manuscript") return "Draft";
  return "General";
}

type Props = {
  token: string;
  comments: SharedComment[];
  figures: Figure[];
  figureLabels: Map<string, string>;
  canComment: boolean;
  hasReview: boolean;
  hasManuscript: boolean;
  composer: Composer;
  onComposerChange: (c: Composer) => void;
  onPosted: (c: SharedComment) => void;
  activeId: string | null;
  onActivate: (c: SharedComment) => void;
  /** true when the passage a comment quotes is no longer in the draft */
  textChanged: (c: SharedComment) => boolean;
  onClose?: () => void;
};

/** Sticky right-hand comments column: composer on top, the thread below. */
export const CommentSidebar = forwardRef<CommentSidebarHandle, Props>(function CommentSidebar(
  {
    token,
    comments,
    figures,
    figureLabels,
    canComment,
    hasReview,
    hasManuscript,
    composer,
    onComposerChange,
    onPosted,
    activeId,
    onActivate,
    textChanged,
    onClose,
  },
  ref,
) {
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useImperativeHandle(ref, () => ({ focusComposer: () => bodyRef.current?.focus() }), []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(NAME_KEY);
      if (saved) setName(saved);
    } catch {
      /* storage unavailable */
    }
  }, []);

  // Keep the focused comment in view.
  useEffect(() => {
    if (!activeId) return;
    listRef.current
      ?.querySelector(`[data-comment-id="${activeId}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeId]);

  const options: { value: string; label: string }[] = [
    { value: "general", label: "General" },
    ...(hasReview ? [{ value: "review", label: "Review" }] : []),
    ...(hasManuscript ? [{ value: "manuscript", label: "Draft" }] : []),
    ...figures.map((f) => ({ value: `figure:${f.id}`, label: figureHeading(figureLabels.get(f.id), f.title) })),
  ];
  const selected = composer.target === "figure" ? `figure:${composer.targetId}` : composer.target;

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    if (!name.trim() || !body.trim()) {
      setError("Add your name and a comment.");
      return;
    }
    setPosting(true);
    try {
      const res = await fetch(`/api/share/${token}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          authorName: name.trim(),
          body: body.trim(),
          target: composer.target,
          targetId: composer.targetId,
          quote: composer.quote,
          parentId: composer.parent?.id ?? null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { comment?: SharedComment; error?: string };
      if (!res.ok || !data.comment) throw new Error(data.error ?? "Could not post the comment");
      try {
        localStorage.setItem(NAME_KEY, name.trim());
      } catch {
        /* storage unavailable */
      }
      onPosted(data.comment);
      setBody("");
      onComposerChange({ target: "general", targetId: null, quote: null });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPosting(false);
    }
  }

  const ordered = comments
    .filter((c) => !c.parentId)
    .sort((a, b) => Number(Boolean(a.resolvedAt)) - Number(Boolean(b.resolvedAt)) || b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="flex h-full min-h-0 flex-col border border-line bg-panel">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h2 className="text-base font-medium tracking-tight text-fg">Comments</h2>
          <p className="text-[11px] text-muted">
            {canComment ? "Select text to comment on it, or write below" : "This link is read-only"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Tag tone="outline">{comments.length}</Tag>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close comments"
              className="flex h-8 w-8 items-center justify-center text-lg text-muted hover:bg-panel-2 hover:text-fg"
            >
              ×
            </button>
          )}
        </div>
      </header>

      {canComment && (
        <form onSubmit={submit} className="shrink-0 space-y-2 border-b border-line p-4">
          {composer.quote && (
            <div className="flex items-start gap-2 border-l-2 border-pink bg-panel-2 px-2 py-1.5">
              <p className="line-clamp-3 flex-1 text-xs italic leading-5 text-muted">“{composer.quote}”</p>
              <button
                type="button"
                onClick={() => onComposerChange({ ...composer, quote: null })}
                aria-label="Remove quoted text"
                className="text-sm leading-none text-muted hover:text-fg"
              >
                ×
              </button>
            </div>
          )}
          {composer.parent ? (
            <div className="flex items-center justify-between gap-2 border-l-2 border-pink bg-panel-2 px-2 py-1.5 text-xs text-muted">
              <span className="min-w-0 truncate">Replying to {composer.parent.authorName}</span>
              <button
                type="button"
                onClick={() => onComposerChange({ target: "general", targetId: null, quote: null })}
                className="hover:text-fg"
              >
                Cancel
              </button>
            </div>
          ) : (
          <div className="flex items-center gap-2">
            <label htmlFor="comment-on" className="text-[11px] text-muted">
              On
            </label>
            <select
              id="comment-on"
              aria-label="Comment on"
              value={selected}
              onChange={(e) => {
                const v = e.target.value;
                if (v.startsWith("figure:")) onComposerChange({ target: "figure", targetId: v.slice(7), quote: null });
                else onComposerChange({ target: v as CommentTarget, targetId: null, quote: v === composer.target ? composer.quote : null });
              }}
              className="h-7 min-w-0 flex-1 border border-line bg-panel-2 px-1.5 text-xs text-fg"
            >
              {options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          )}
          <input
            aria-label="Your name"
            name="authorName"
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            className="h-8 w-full border border-line bg-panel-2 px-2.5 text-xs text-fg focus:border-pink focus:outline-none"
          />
          <textarea
            ref={bodyRef}
            aria-label="Comment"
            name="body"
            rows={3}
            placeholder={composer.quote ? "Comment on the selected text…" : "Share feedback or a question…"}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
            }}
            maxLength={4000}
            className="w-full resize-y border border-line bg-panel-2 p-2.5 text-sm leading-6 text-fg focus:border-pink focus:outline-none"
          />
          {error && (
            <p className="text-xs text-ember" role="alert">
              {error}
            </p>
          )}
          <Button size="sm" type="submit" loading={posting} className="w-full">
            {composer.parent ? "Post reply" : "Post comment"}
          </Button>
        </form>
      )}

      <ul ref={listRef} className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
        {ordered.length === 0 && <li className="p-4 text-xs text-muted">No comments yet.</li>}
        {ordered.map((c) => {
          const active = c.id === activeId;
          return (
            <li key={c.id} data-comment-id={c.id}>
              <button
                type="button"
                onClick={() => onActivate(c)}
                className={`block w-full px-4 py-3 text-left transition-colors hover:bg-panel-2 ${active ? "bg-panel-2 shadow-[inset_2px_0_0_var(--color-pink)]" : ""}`}
              >
                <span className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-medium text-fg">{c.authorName}</span>
                  <Tag tone="outline">{targetName(c.target, c.targetId, figures, figureLabels)}</Tag>
                  <span className="font-mono text-[10px] text-muted">{fmtDateTime(c.createdAt)}</span>
                  {c.resolvedAt && <Tag tone="mint">Resolved</Tag>}
                </span>
                {c.quote && (
                  <span className="mt-2 line-clamp-2 block border-l-2 border-pink/60 pl-2 text-xs italic leading-5 text-muted">
                    “{c.quote}”
                  </span>
                )}
                {textChanged(c) && <span className="mt-1 block text-[11px] text-acid">This text has since changed</span>}
                <span className="mt-1.5 block whitespace-pre-wrap text-sm leading-6 text-fg">{c.body}</span>
              </button>
              <div className="space-y-2 px-4 pb-3 empty:hidden">
                {comments
                  .filter((r) => r.parentId === c.id)
                  .map((r) => (
                    <div key={r.id} data-comment-id={r.id} className="border-l border-line pl-3">
                      <span className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-medium text-fg">{r.authorName}</span>
                        <span className="font-mono text-[10px] text-muted">{fmtDateTime(r.createdAt)}</span>
                      </span>
                      <span className="mt-1 block whitespace-pre-wrap text-sm leading-6 text-fg">{r.body}</span>
                    </div>
                  ))}
                {canComment && !c.resolvedAt && (
                  <button
                    type="button"
                    onClick={() => {
                      onComposerChange({ target: c.target, targetId: c.targetId, quote: null, parent: c });
                      bodyRef.current?.focus();
                    }}
                    className="text-[11px] text-muted hover:text-fg"
                  >
                    Reply
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
});
