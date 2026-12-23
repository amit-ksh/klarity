"use client";

import { useEffect, useRef, useState } from "react";
import { Markdown } from "@/components/ui";

/** Split markdown into editable blocks: runs of lines separated by blank lines. */
export function splitBlocks(markdown: string): string[] {
  return markdown
    .replace(/\r\n/g, "\n")
    .split(/\n[ \t]*\n/)
    .map((b) => b.replace(/^\n+|\s+$/g, ""))
    .filter((b) => b.trim().length > 0);
}

export const joinBlocks = (blocks: string[]) => blocks.join("\n\n") + "\n";

/**
 * The manuscript, rendered as the reader sees it, where every paragraph, heading
 * or list can be clicked and edited in place. Each committed change is handed
 * to `onCommit` with the whole updated markdown.
 */
export function InlineDraftEditor({
  markdown,
  onCommit,
  onCitation,
  renderFigure,
  styleBlock = (block) => block,
  disabled,
}: {
  markdown: string;
  onCommit: (markdown: string) => void;
  onCitation: (n: number) => void;
  renderFigure: (id: string, title: string) => React.ReactNode;
  /** shows a block in the project's citation style; editing still works on the stored text */
  styleBlock?: (block: string) => string;
  disabled?: boolean;
}) {
  const blocks = splitBlocks(markdown);
  const [editing, setEditing] = useState<number | null>(null);
  const [value, setValue] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = area.current;
    if (editing == null || !el) return;
    el.focus();
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [editing]);

  function begin(index: number) {
    if (disabled) return;
    // A drag that selected text is for commenting, not editing.
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim()) return;
    setValue(index < blocks.length ? blocks[index] : "");
    setEditing(index);
  }

  function commit() {
    if (editing == null) return;
    const next = [...blocks];
    const replacement = splitBlocks(value);
    next.splice(editing, editing < blocks.length ? 1 : 0, ...replacement);
    setEditing(null);
    const updated = joinBlocks(next);
    if (updated.trim() !== joinBlocks(blocks).trim()) onCommit(updated);
  }

  function grow(el: HTMLTextAreaElement) {
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }

  const editor = (index: number) => (
    <div key={`edit-${index}`} className="border border-pink bg-panel-2">
      <textarea
        ref={area}
        aria-label={index < blocks.length ? `Edit paragraph ${index + 1}` : "New paragraph"}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          grow(e.target);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            setEditing(null);
          } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            commit();
          }
        }}
        rows={2}
        className="block w-full resize-none bg-transparent p-3 font-mono text-[13px] leading-6 text-fg focus:outline-none"
      />
      <p className="border-t border-line px-3 py-1.5 text-[11px] text-muted">
        Markdown · leave a blank line to split paragraphs · click outside or Ctrl+Enter to save · Esc to cancel
      </p>
    </div>
  );

  return (
    <div className="space-y-3">
      {blocks.map((block, i) =>
        editing === i ? (
          editor(i)
        ) : (
          <div
            key={`${i}-${block.slice(0, 24)}`}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("button, a")) return;
              begin(i);
            }}
            className="relative -mx-2 cursor-text border border-transparent px-2 py-0.5 transition-colors focus-within:border-dashed focus-within:border-line hover:border-dashed hover:border-line"
          >
            {/* Clicking the text is a shortcut for the mouse; this is the control, shown on focus. */}
            <button
              type="button"
              onClick={() => begin(i)}
              disabled={disabled}
              className="sr-only focus:not-sr-only focus:absolute focus:-top-3 focus:right-0 focus:z-10 focus:bg-pink focus:px-2 focus:py-1 focus:text-xs focus:text-ink"
            >
              Edit paragraph {i + 1}
            </button>
            <Markdown markdown={styleBlock(block)} onCitation={onCitation} renderFigure={renderFigure} />
          </div>
        ),
      )}
      {editing === blocks.length ? (
        editor(blocks.length)
      ) : (
        <button
          type="button"
          onClick={() => begin(blocks.length)}
          disabled={disabled}
          className="w-full border border-dashed border-line py-2 text-xs text-muted transition-colors hover:border-pink hover:text-fg disabled:opacity-40"
        >
          + Add paragraph
        </button>
      )}
    </div>
  );
}
