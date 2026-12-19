/**
 * Locate a quoted passage inside rendered text, ignoring whitespace differences
 * (a browser selection joins paragraphs with newlines; the DOM text does not).
 */
export function findQuoteRange(container: HTMLElement, quote: string): Range | null {
  const needle = quote.replace(/\s+/g, "");
  if (!needle) return null;
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const map: { node: Text; offset: number }[] = [];
  let flat = "";
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    // Skip KaTeX's hidden MathML copy so math is matched once, as displayed.
    if (node.parentElement?.closest(".katex-mathml")) continue;
    const text = node.nodeValue ?? "";
    for (let i = 0; i < text.length; i++) {
      if (/\s/.test(text[i])) continue;
      flat += text[i];
      map.push({ node, offset: i });
    }
  }
  const at = flat.indexOf(needle);
  if (at < 0) return null;
  const start = map[at];
  const end = map[at + needle.length - 1];
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset + 1);
  return range;
}

type HighlightRegistry = Map<string, unknown>;
type HighlightCtor = new (...ranges: Range[]) => unknown;

/** The CSS Custom Highlight API, when the browser has it. */
export function highlightApi(): { registry: HighlightRegistry; Highlight: HighlightCtor } | null {
  if (typeof window === "undefined" || typeof CSS === "undefined") return null;
  const registry = (CSS as unknown as { highlights?: HighlightRegistry }).highlights;
  const Highlight = (window as unknown as { Highlight?: HighlightCtor }).Highlight;
  return registry && Highlight ? { registry, Highlight } : null;
}

/** The text position under a viewport point, across browsers. */
export function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  if (doc.caretPositionFromPoint) {
    const pos = doc.caretPositionFromPoint(x, y);
    return pos ? { node: pos.offsetNode, offset: pos.offset } : null;
  }
  const range = doc.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}
