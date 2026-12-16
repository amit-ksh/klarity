"use client";

import clsx from "clsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { htmlToMarkdown, markdownToHtml } from "@/lib/markdown-html";

type FloatPos = { left: number; top: number };

const TOOL_BUTTON =
  "flex h-7 min-w-7 items-center justify-center px-2 text-[11px] font-medium text-muted transition-colors hover:bg-panel-2 hover:text-fg";

/**
 * Rich draft editor: edit the manuscript/review in place with preview styling,
 * without knowing Markdown. Selecting text opens a floating style menu
 * (bold, italic, headings, lists, quote, code). A Markdown source toggle
 * remains for advanced users.
 */
export function RichDraftEditor({
  value,
  onChange,
  ariaLabel = "Draft editor",
}: {
  value: string;
  onChange: (markdown: string) => void;
  ariaLabel?: string;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const [mode, setMode] = useState<"rich" | "source">("rich");
  const [floatPos, setFloatPos] = useState<FloatPos | null>(null);
  const [words, setWords] = useState(0);

  const countWords = useCallback((text: string) => {
    const n = text.trim() ? text.trim().split(/\s+/).length : 0;
    setWords(n);
  }, []);

  const sync = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const md = htmlToMarkdown(el.innerHTML);
    onChange(md);
    countWords(md);
  }, [onChange, countWords]);

  // Fill the editor from Markdown on mount and when switching back from source mode.
  useEffect(() => {
    if (mode !== "rich") return;
    const el = editorRef.current;
    if (!el) return;
    el.innerHTML = markdownToHtml(valueRef.current);
    countWords(valueRef.current);
  }, [mode, countWords]);

  const updateFloat = useCallback(() => {
    if (mode !== "rich") {
      setFloatPos(null);
      return;
    }
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0 || sel.isCollapsed) {
      setFloatPos(null);
      return;
    }
    if (!el.contains(sel.anchorNode) || !el.contains(sel.focusNode)) {
      setFloatPos(null);
      return;
    }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!rect || (!rect.width && !rect.height)) {
      setFloatPos(null);
      return;
    }
    const width = 344;
    const left = Math.min(
      Math.max(8, rect.left + rect.width / 2 - width / 2),
      Math.max(8, window.innerWidth - width - 8),
    );
    const top = rect.top > 64 ? rect.top - 46 : rect.bottom + 10;
    setFloatPos({ left, top });
  }, [mode]);

  useEffect(() => {
    if (mode !== "rich") return;
    const onSelection = () => updateFloat();
    const onScroll = () => setFloatPos(null);
    document.addEventListener("selectionchange", onSelection);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("selectionchange", onSelection);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [mode, updateFloat]);

  function exec(command: string, arg?: string) {
    const el = editorRef.current;
    if (!el) return;
    if (document.activeElement !== el) el.focus();
    document.execCommand(command, false, arg);
    sync();
    requestAnimationFrame(updateFloat);
  }

  function onEditorInput() {
    sync();
  }

  function onEditorKeyUp() {
    updateFloat();
  }

  function onEditorMouseUp() {
    window.setTimeout(updateFloat, 0);
  }

  function onPaste(e: React.ClipboardEvent<HTMLDivElement>) {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    document.execCommand("insertText", false, text);
    sync();
  }

  const tool = (
    label: string,
    title: string,
    action: () => void,
    className?: string,
  ) => (
    <button
      key={title}
      type="button"
      aria-label={title}
      title={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={action}
      className={clsx(TOOL_BUTTON, className)}
    >
      {label}
    </button>
  );

  const tools = (
    <>
      {tool("B", "Bold", () => exec("bold"), "font-bold")}
      {tool("I", "Italic", () => exec("italic"), "italic font-serif")}
      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      {tool("H1", "Heading 1", () => exec("formatBlock", "<h1>"))}
      {tool("H2", "Heading 2", () => exec("formatBlock", "<h2>"))}
      {tool("H3", "Heading 3", () => exec("formatBlock", "<h3>"))}
      {tool("¶", "Paragraph", () => exec("formatBlock", "<p>"))}
      <span aria-hidden className="mx-1 h-4 w-px bg-line" />
      {tool("• List", "Bulleted list", () => exec("insertUnorderedList"))}
      {tool("1. List", "Numbered list", () => exec("insertOrderedList"))}
      {tool("❝", "Quote", () => exec("formatBlock", "<blockquote>"))}
      {tool("</>", "Code block", () => exec("formatBlock", "<pre>"), "font-mono")}
    </>
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1 border border-line bg-panel px-1.5 py-1">
        {mode === "rich" ? (
          tools
        ) : (
          <span className="px-2 py-1 text-[11px] text-muted">
            Markdown source — edit the raw text
          </span>
        )}
        <button
          type="button"
          onClick={() => setMode((m) => (m === "rich" ? "source" : "rich"))}
          className="ml-auto flex h-7 items-center gap-1.5 border border-line bg-panel-2 px-2 text-[11px] text-fg transition-colors hover:border-pink"
        >
          {mode === "rich" ? "Markdown source" : "Rich editor"}
        </button>
      </div>

      {mode === "rich" ? (
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel}
          spellCheck
          onInput={onEditorInput}
          onKeyUp={onEditorKeyUp}
          onMouseUp={onEditorMouseUp}
          onBlur={() => setFloatPos(null)}
          onPaste={onPaste}
          className="draft-editor max-h-[70vh] min-h-[420px] w-full overflow-y-auto border border-line bg-panel-2/40 p-4 text-fg focus:border-pink focus:outline-none"
        />
      ) : (
        <textarea
          aria-label={`${ariaLabel} (Markdown)`}
          rows={22}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            countWords(e.target.value);
          }}
          className="max-h-[70vh] w-full overflow-y-auto border border-line bg-panel-2 p-3 font-mono text-xs leading-6 text-fg focus:border-pink focus:outline-none"
        />
      )}

      <p className="text-[11px] text-muted">
        {mode === "rich"
          ? "Select any text to style it. Markdown is generated automatically when you save."
          : "Markdown source mode — formatting characters like ** and # are saved as written."}{" "}
        · {words} words
      </p>

      {floatPos && mode === "rich" && (
        <div
          role="toolbar"
          aria-label="Text styles"
          onMouseDown={(e) => e.preventDefault()}
          style={{ left: floatPos.left, top: floatPos.top }}
          className="fixed z-[70] flex max-w-[calc(100vw-1rem)] flex-wrap items-center gap-0.5 border border-line bg-panel p-1 shadow-xl"
        >
          {tools}
        </div>
      )}
    </div>
  );
}
