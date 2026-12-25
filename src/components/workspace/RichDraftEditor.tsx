"use client";

import clsx from "clsx";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { embedLine, numberEmbeds } from "@/lib/embeds";
import { figureBlockHtml } from "@/lib/markdown-html";
import type { DatasetAnalysis, Figure } from "@/lib/schemas";
import { EditorBlocks, shift } from "./editorBlocks";
import { EditorFigure } from "./EditorFigure";
import { InsertMenu, uploadImage } from "./InsertMenu";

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
  projectId,
  figures: savedFigures,
  dataset,
  onFigureAdded,
  live,
}: {
  value: string;
  onChange: (markdown: string) => void;
  ariaLabel?: string;
  projectId: string;
  figures: Figure[];
  dataset: DatasetAnalysis | null;
  /** a figure was created from the editor, so the project should be reloaded */
  onFigureAdded: () => void;
  /** set when others can edit the same text at the same time */
  live?: {
    revision: number;
    peers: { name: string; index: number }[];
    cursorIndex: React.RefObject<() => number | null>;
    undo: () => void;
    redo: () => void;
    pause: (paused: boolean) => void;
  };
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const blocks = useRef<EditorBlocks | null>(null);
  /** The block the cursor was last in, because opening the Insert menu moves focus away. */
  const cursorBlock = useRef<Element | null>(null);
  const roots = useRef(new Map<HTMLElement, Root>());
  /** Figures added here, until the reloaded project includes them. */
  const [added, setAdded] = useState<Figure[]>([]);
  const figures = useMemo(
    () => [...savedFigures, ...added.filter((a) => !savedFigures.some((f) => f.id === a.id))],
    [savedFigures, added],
  );
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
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
    const md = blocks.current?.read() ?? "";
    onChange(md);
    countWords(md);
  }, [onChange, countWords]);

  /** Draw the figure blocks. The editor's HTML is not managed by React, but each figure in it is. */
  const drawFigures = useCallback(() => {
    const el = editorRef.current;
    for (const [node, root] of roots.current) {
      if (el?.contains(node)) continue;
      roots.current.delete(node);
      window.setTimeout(() => root.unmount(), 0);
    }
    if (!el) return;
    const labels = numberEmbeds(blocks.current?.read(), figures);
    for (const node of el.querySelectorAll<HTMLElement>("figure[data-figure]")) {
      let root = roots.current.get(node);
      if (!root) {
        node.replaceChildren(); // undo can bring back a dead copy of the drawing
        root = createRoot(node);
        roots.current.set(node, root);
      }
      const id = node.dataset.figure ?? "";
      root.render(
        <EditorFigure
          figure={figures.find((f) => f.id === id)}
          title={node.dataset.title ?? ""}
          label={labels.get(id)}
          projectId={projectId}
          dataset={dataset}
          onMove={(direction) => {
            const other = direction < 0 ? node.previousElementSibling : node.nextElementSibling;
            if (!other) return;
            if (direction < 0) other.before(node);
            else other.after(node);
            sync();
            node.scrollIntoView({ block: "nearest" });
          }}
          onRemove={() => {
            node.remove();
            sync();
          }}
        />,
      );
    }
    // Without a paragraph after it, there is nowhere to type below a final figure.
    if (el.lastElementChild?.matches("figure")) el.insertAdjacentHTML("beforeend", "<p><br></p>");
  }, [figures, projectId, dataset, sync]);

  useEffect(() => {
    const mounted = roots.current;
    return () => {
      for (const root of mounted.values()) window.setTimeout(() => root.unmount(), 0);
      mounted.clear();
    };
  }, []);

  function insertFigure(figure: Figure) {
    setAdded((prev) => [...prev, figure]);
    if (mode === "source") {
      const area = sourceRef.current;
      const text = valueRef.current;
      // Finish the current line first: an embed needs a line of its own.
      const from = area?.selectionEnd ?? text.length;
      const lineEnd = text.indexOf("\n", from);
      const at = lineEnd < 0 ? text.length : lineEnd;
      onChange(`${text.slice(0, at).trimEnd()}\n\n${embedLine(figure)}\n\n${text.slice(at).trimStart()}`.trim());
      return;
    }
    const el = editorRef.current;
    if (!el) return;
    const holder = document.createElement("div");
    holder.innerHTML = figureBlockHtml(figure.id, figure.title);
    const node = holder.firstElementChild!;
    const block = cursorBlock.current;
    if (block && el.contains(block)) {
      block.after(node);
      if (block.matches("p, div") && !block.textContent?.trim()) block.remove();
    } else el.append(node);
    cursorBlock.current = node;
    sync();
    node.scrollIntoView({ block: "nearest" });
  }

  async function upload(files: Iterable<File>) {
    setUploading(true);
    setUploadError(null);
    try {
      for (const file of files) insertFigure(await uploadImage(projectId, file));
      onFigureAdded();
    } catch (e) {
      setUploadError((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  // Fill the editor from Markdown on mount and when switching back from source mode.
  useEffect(() => {
    if (mode !== "rich") return;
    const el = editorRef.current;
    if (!el) return;
    blocks.current = new EditorBlocks(el);
    blocks.current.fill(valueRef.current);
    countWords(valueRef.current);
    return () => {
      blocks.current = null;
    };
  }, [mode, countWords]);

  // Take in what others typed. Before the browser reports the moved cursor, hence a layout effect.
  const revision = live?.revision;
  const sourceText = useRef(value);
  useLayoutEffect(() => {
    if (revision === undefined) return;
    if (mode === "rich") blocks.current?.patch(valueRef.current);
    else if (sourceRef.current && document.activeElement === sourceRef.current) {
      const area = sourceRef.current;
      const [from, to] = sourceSelection.current;
      area.setSelectionRange(shift(sourceText.current, valueRef.current, from), shift(sourceText.current, valueRef.current, to));
    }
    countWords(valueRef.current);
  }, [revision, mode, countWords]);
  useEffect(() => {
    sourceText.current = value;
  }, [value]);
  /** The browser moves the cursor to the end when the text is replaced, so remember where it was. */
  const sourceSelection = useRef<[number, number]>([0, 0]);
  useEffect(() => {
    const area = sourceRef.current;
    if (mode !== "source" || !area) return;
    const track = () => {
      sourceSelection.current = [area.selectionStart, area.selectionEnd];
    };
    area.addEventListener("selectionchange", track);
    return () => area.removeEventListener("selectionchange", track);
  }, [mode]);

  const cursorIndex = live?.cursorIndex;
  useEffect(() => {
    if (!cursorIndex) return;
    cursorIndex.current = () => (mode === "rich" ? (blocks.current?.cursorIndex() ?? null) : sourceSelection.current[1]);
    return () => {
      cursorIndex.current = () => null;
    };
  }, [cursorIndex, mode]);

  // Must come after the effect above, which creates the figure blocks.
  // Any edit can add, move or remove a figure, which renumbers the rest.
  useEffect(() => {
    if (mode === "rich") drawFigures();
  }, [mode, value, drawFigures]);
  const peers = live?.peers;
  useEffect(() => {
    if (mode === "rich" && peers) blocks.current?.mark(peers);
  }, [mode, value, peers]);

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
    const onSelection = () => {
      const el = editorRef.current;
      let node: Node | null = window.getSelection()?.anchorNode ?? null;
      while (node && node.parentNode !== el) node = node.parentNode;
      if (node instanceof Element) cursorBlock.current = node;
      updateFloat();
    };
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

  /** The browser's own undo would also undo what others typed. */
  function onKeyDown(e: React.KeyboardEvent) {
    if (!live || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    e.preventDefault();
    if (key === "y" || e.shiftKey) live.redo();
    else live.undo();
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
    const images = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
    // Office apps add a picture of copied text; the text is what was meant.
    if (images.length && !text.trim()) {
      void upload(images);
      return;
    }
    document.execCommand("insertText", false, text);
    sync();
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>) {
    const images = [...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    e.preventDefault();
    let node = e.target as Node | null;
    while (node && node.parentNode !== editorRef.current) node = node.parentNode;
    if (node instanceof Element) cursorBlock.current = node;
    void upload(images);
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
        <span aria-hidden className="mx-1 h-4 w-px bg-line" />
        <InsertMenu
          projectId={projectId}
          figures={figures}
          onInsert={(figure) => {
            insertFigure(figure);
            if (!savedFigures.some((f) => f.id === figure.id)) onFigureAdded();
          }}
          onUpload={(file) => void upload([file])}
        />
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
          onKeyDown={onKeyDown}
          onCompositionStart={() => live?.pause(true)}
          onCompositionEnd={() => {
            sync();
            live?.pause(false);
          }}
          onKeyUp={onEditorKeyUp}
          onMouseUp={onEditorMouseUp}
          onBlur={() => setFloatPos(null)}
          onPaste={onPaste}
          onDrop={onDrop}
          className="draft-editor max-h-[70vh] min-h-[420px] w-full overflow-y-auto border border-line bg-panel-2/40 p-4 text-fg focus:border-pink focus:outline-none"
        />
      ) : (
        <textarea
          ref={sourceRef}
          aria-label={`${ariaLabel} (Markdown)`}
          rows={22}
          value={value}
          onKeyDown={onKeyDown}
          onChange={(e) => {
            sourceSelection.current = [e.target.selectionStart, e.target.selectionEnd];
            onChange(e.target.value);
            countWords(e.target.value);
          }}
          className="max-h-[70vh] w-full overflow-y-auto border border-line bg-panel-2 p-3 font-mono text-xs leading-6 text-fg focus:border-pink focus:outline-none"
        />
      )}

      {uploading && (
        <p className="text-xs text-muted" role="status">
          Uploading image…
        </p>
      )}
      {uploadError && (
        <p className="text-xs text-ember" role="alert">
          {uploadError}
        </p>
      )}
      <p className="text-[11px] text-muted">
        {mode === "rich"
          ? "Select any text to style it. Paste or drop an image to insert it. Markdown is generated automatically when you save."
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
