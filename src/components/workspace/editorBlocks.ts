import { markdownBlocks, nodeToMarkdown } from "@/lib/markdown-html";

/**
 * Keeps the editor's elements and the draft's Markdown in step, block by block.
 *
 * Reading back a block nobody touched returns its original source, not a re-formatted
 * copy. Without that, opening a draft would already "edit" it. Writing changes from
 * elsewhere replaces only the blocks that differ, so the cursor and drawings elsewhere stay.
 */
type Entry = { src: string; read: string; gap: string; prev: Node | null };

export class EditorBlocks {
  private entries = new WeakMap<Node, Entry>();
  private lead = "";
  private tail = "";
  constructor(private root: HTMLElement) {}

  fill(markdown: string) {
    this.root.innerHTML = markdownBlocks(markdown).map((b) => b.html).join("");
    this.remember(markdown, [...this.root.childNodes]);
  }

  private remember(markdown: string, nodes: Node[]) {
    const text = markdown.replace(/\r\n/g, "\n");
    let end = 0;
    let prev: Node | null = null;
    markdownBlocks(text).forEach((block, i) => {
      const node = nodes[i];
      const gap = text.slice(end, block.start);
      if (!i) this.lead = gap;
      this.entries.set(node, { src: block.src, read: nodeToMarkdown(node), gap, prev });
      end = block.start + block.src.length;
      prev = node;
    });
    this.tail = text.slice(end);
  }

  /** Blocks with content, in order, with their position in the Markdown. */
  private walk() {
    const out: { node: Node; gap: string; src: string; start: number }[] = [];
    let at = 0;
    let prev: Node | null = null;
    for (const node of this.root.childNodes) {
      const read = nodeToMarkdown(node);
      if (!read) continue;
      let entry = this.entries.get(node);
      if (!entry || entry.read !== read) {
        entry = { src: read, read, gap: entry?.gap ?? "\n\n", prev: entry?.prev ?? null };
        this.entries.set(node, entry);
      }
      // The original spacing only still applies between the same two neighbours.
      const gap = !out.length ? this.lead : entry.prev === prev && prev ? entry.gap : "\n\n";
      at += gap.length;
      out.push({ node, gap, src: entry.src, start: at });
      at += entry.src.length;
      prev = node;
    }
    return out;
  }

  read(): string {
    const text = this.walk()
      .map((b) => b.gap + b.src)
      .join("");
    return text ? text + this.tail : "";
  }

  /** Show a newer version of the draft, changing as little of the page as possible. */
  patch(markdown: string) {
    const next = markdownBlocks(markdown);
    const now = this.walk();
    let head = 0;
    while (head < now.length && head < next.length && now[head].src === next[head].src) head++;
    let foot = 0;
    while (
      foot < now.length - head &&
      foot < next.length - head &&
      now[now.length - 1 - foot].src === next[next.length - 1 - foot].src
    )
      foot++;
    const old = now.slice(head, now.length - foot);
    const fresh = next.slice(head, next.length - foot);
    const caret = this.caret();

    // Blocks that only moved keep their element, and with it a figure's drawing.
    const spare = new Map<string, Node[]>();
    for (const o of old) spare.set(o.src, [...(spare.get(o.src) ?? []), o.node]);
    const before = now[now.length - foot]?.node ?? null;
    const placed = fresh.map((block, i) => {
      const reused = spare.get(block.src)?.shift();
      const node = reused ?? element(block.html);
      // Blocks are matched by place when their number is the same, to follow the cursor.
      if (caret && !reused && old.length === fresh.length && old[i].node === caret.block) {
        caret.block = node;
        keepTypedSpace(node, caret.text, caret.focus);
      }
      return node;
    });
    const keep = new Set(placed);
    let anchor: Node | null = before;
    for (let i = placed.length - 1; i >= 0; i--) {
      if (placed[i].nextSibling !== anchor || placed[i].parentNode !== this.root) this.root.insertBefore(placed[i], anchor);
      anchor = placed[i];
    }
    for (const o of old) if (!keep.has(o.node)) o.node.parentNode?.removeChild(o.node);
    this.remember(markdown, [
      ...now.slice(0, head).map((b) => b.node),
      ...placed,
      ...now.slice(now.length - foot).map((b) => b.node),
    ]);
    if (caret) this.restore(caret);
  }

  /* ── the cursor ── */

  private blockOf(node: Node | null): Node | null {
    while (node && node.parentNode !== this.root) node = node.parentNode;
    return node;
  }

  private caret() {
    const sel = window.getSelection();
    const block = sel?.rangeCount ? this.blockOf(sel.focusNode) : null;
    if (!sel || !block) return null;
    const offset = (node: Node | null, at: number) => {
      const range = document.createRange();
      range.selectNodeContents(block);
      try {
        range.setEnd(node!, at);
      } catch {
        return 0;
      }
      return range.toString().length;
    };
    const focus = offset(sel.focusNode, sel.focusOffset);
    const anchor = this.blockOf(sel.anchorNode) === block ? offset(sel.anchorNode, sel.anchorOffset) : focus;
    return { block, text: block.textContent ?? "", anchor, focus };
  }

  private restore(caret: NonNullable<ReturnType<EditorBlocks["caret"]>>) {
    if (!this.root.contains(caret.block)) return;
    const text = caret.block.textContent ?? "";
    const sel = window.getSelection();
    if (text === caret.text && this.blockOf(sel?.focusNode ?? null) === caret.block) return; // never moved
    const anchor = this.point(caret.block, shift(caret.text, text, caret.anchor));
    const focus = this.point(caret.block, shift(caret.text, text, caret.focus));
    sel?.setBaseAndExtent(anchor.node, anchor.offset, focus.node, focus.offset);
  }

  private point(block: Node, offset: number) {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let last: Node | null = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const length = node.nodeValue!.length;
      if (offset <= length) return { node, offset };
      offset -= length;
      last = node;
    }
    return last ? { node: last, offset: last.nodeValue!.length } : { node: block, offset: 0 };
  }

  /** Roughly where the cursor is in the Markdown: exact to the block, close within it. */
  cursorIndex(): number | null {
    const caret = this.caret();
    const found = caret && this.walk().find((b) => b.node === caret.block);
    return found ? found.start + Math.min(caret.focus, found.src.length) : null;
  }

  /** Mark the blocks where others are, by their position in the Markdown. */
  mark(peers: { name: string; index: number }[]) {
    const names = new Map<Node, string[]>();
    const blocks = this.walk();
    for (const peer of peers) {
      const block = blocks.findLast((b) => b.start <= peer.index) ?? blocks[0];
      if (block) names.set(block.node, [...(names.get(block.node) ?? []), peer.name]);
    }
    for (const node of this.root.children) {
      const label = names.get(node)?.join(", ");
      if (label) node.setAttribute("data-peer", label);
      else node.removeAttribute("data-peer");
    }
  }
}

/**
 * Markdown has no trailing spaces, so a space just typed at the end of a block is only on
 * the page. Carry it over when the block is replaced, or the next word sticks to the last.
 */
function keepTypedSpace(node: Node, typed: string, caret: number) {
  const space = typed.match(/\s+$/)?.[0];
  if (!space || caret <= typed.length - space.length || /\s$/.test(node.textContent ?? "")) return;
  let last: Node = node;
  while (last.lastChild) last = last.lastChild;
  // A plain space at the end of a block is not shown and swallows the cursor.
  if (last.nodeType === Node.TEXT_NODE) last.nodeValue += "\u00a0";
  else node.appendChild(document.createTextNode("\u00a0"));
}

function element(html: string): Node {
  const holder = document.createElement("template");
  holder.innerHTML = html;
  return holder.content.firstChild!;
}

/** Where a position ends up after the text around it changed. */
export function shift(before: string, after: string, at: number): number {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  if (at <= start) return at;
  let end = 0;
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  return at >= before.length - end ? at + after.length - before.length : Math.min(at, after.length - end);
}
