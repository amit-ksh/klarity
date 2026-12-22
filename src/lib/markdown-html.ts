/**
 * Lightweight Markdown ⇄ HTML conversion for the rich draft editor.
 * Handles the subset Klarity drafts use: headings, paragraphs, bold/italic/code,
 * links, bullet and ordered lists, blockquotes, code fences and rules.
 */

import { embedLine, parseEmbed } from "./embeds";

/** An embedded figure in the rich editor: one block, filled in and controlled by the editor. */
export const figureBlockHtml = (id: string, title: string) =>
  `<figure contenteditable="false" data-figure="${escapeHtml(id)}" data-title="${escapeHtml(title)}"></figure>`;

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function inlineMarkdownToHtml(text: string): string {
  let html = escapeHtml(text);
  // Protect inline code spans from further formatting.
  const codeSpans: string[] = [];
  html = html.replace(/`([^`]+)`/g, (_, code: string) => {
    codeSpans.push(`<code>${code}</code>`);
    return `\u0000${codeSpans.length - 1}\u0000`;
  });
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  html = html.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
    '<a href="$2" target="_blank" rel="noreferrer">$1</a>',
  );
  html = html.replace(/\u0000(\d+)\u0000/g, (_, i: string) => codeSpans[Number(i)] ?? "");
  return html;
}

/** One top-level element, and where its source sits in the Markdown. */
export type MarkdownBlock = { html: string; src: string; start: number };

/** Split Markdown into the blocks the editor shows, each rendering to exactly one element. */
export function markdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const starts: number[] = [];
  let offset = 0;
  for (const line of lines) {
    starts.push(offset);
    offset += line.length + 1;
  }
  const out: MarkdownBlock[] = [];
  const push = (html: string, from: number, to: number) =>
    out.push({ html, src: lines.slice(from, to + 1).join("\n"), start: starts[from] });

  let paragraph: { from: number; to: number; text: string[] } | null = null;
  let list: { kind: "ul" | "ol"; from: number; to: number; items: string[] } | null = null;
  let code: { from: number; text: string[] } | null = null;

  const flushAll = () => {
    if (paragraph) push(`<p>${inlineMarkdownToHtml(paragraph.text.join(" "))}</p>`, paragraph.from, paragraph.to);
    paragraph = null;
    if (list) {
      const items = list.items.map((item) => `<li>${inlineMarkdownToHtml(item)}</li>`).join("");
      push(`<${list.kind}>${items}</${list.kind}>`, list.from, list.to);
    }
    list = null;
  };

  lines.forEach((raw, i) => {
    const line = raw.trimEnd();
    if (/^```/.test(line.trim())) {
      if (code) {
        push(`<pre><code>${escapeHtml(code.text.join("\n"))}</code></pre>`, code.from, i);
        code = null;
      } else {
        flushAll();
        code = { from: i, text: [] };
      }
      return;
    }
    if (code) {
      code.text.push(raw);
      return;
    }
    if (!line.trim()) return flushAll();
    const single = (html: string) => {
      flushAll();
      push(html, i, i);
    };
    const embed = parseEmbed(line);
    if (embed) return single(figureBlockHtml(embed.id, embed.title));
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) return single(`<h${heading[1].length}>${inlineMarkdownToHtml(heading[2].trim())}</h${heading[1].length}>`);
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) return single("<hr>");
    const item = line.match(/^\s*(?:([-*+])|\d+[.)])\s+(.*)$/);
    if (item) {
      const kind = item[1] ? "ul" : "ol";
      if (!list || list.kind !== kind) {
        flushAll();
        list = { kind, from: i, to: i, items: [] };
      }
      list.items.push(item[2].trim());
      list.to = i;
      return;
    }
    const quote = line.match(/^>\s?(.*)$/);
    if (quote) return single(`<blockquote>${inlineMarkdownToHtml(quote[1].trim())}</blockquote>`);
    if (!paragraph) {
      flushAll();
      paragraph = { from: i, to: i, text: [] };
    }
    paragraph.text.push(line.trim());
    paragraph.to = i;
  });
  // Assigned inside the callback above, which the compiler can't follow.
  const open = code as { from: number; text: string[] } | null;
  if (open) push(`<pre><code>${escapeHtml(open.text.join("\n"))}</code></pre>`, open.from, lines.length - 1);
  flushAll();
  return out;
}

export const markdownToHtml = (markdown: string) => markdownBlocks(markdown).map((b) => b.html).join("");

/* ── HTML → Markdown ─────────────────────────────────────────────────── */

function inlineFromNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/ /g, " ");
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const inner = () => Array.from(el.childNodes).map(inlineFromNode).join("");
  switch (tag) {
    case "br":
      return "\n";
    case "strong":
    case "b": {
      const text = inner();
      const lead = text.match(/^\s*/)?.[0] ?? "";
      const trail = text.match(/\s*$/)?.[0] ?? "";
      const core = text.trim();
      return core ? `${lead}**${core}**${trail}` : text;
    }
    case "em":
    case "i": {
      const text = inner();
      const lead = text.match(/^\s*/)?.[0] ?? "";
      const trail = text.match(/\s*$/)?.[0] ?? "";
      const core = text.trim();
      return core ? `${lead}*${core}*${trail}` : text;
    }
    case "code":
      return `\`${(el.textContent ?? "").replace(/`/g, "")}\``;
    case "a": {
      const href = el.getAttribute("href") ?? "";
      const text = inner();
      return href ? `[${text}](${href})` : text;
    }
    case "p":
    case "div":
      return `${inner()}\n`;
    default:
      return inner();
  }
}

function blockFromNode(node: Node, indent = ""): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = (node.textContent ?? "").replace(/ /g, " ").trim();
    return text ? `${indent}${text}` : "";
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === "figure") {
    const id = el.dataset.figure;
    return id ? embedLine({ id, title: el.dataset.title ?? "" }) : "";
  }
  if (/^h[1-6]$/.test(tag)) {
    const level = Number(tag[1]);
    const text = Array.from(el.childNodes).map(inlineFromNode).join("").trim();
    return text ? `${indent}${"#".repeat(level)} ${text}` : "";
  }
  if (tag === "p") {
    const text = Array.from(el.childNodes).map(inlineFromNode).join("").trim();
    return text ? `${indent}${text}` : "";
  }
  if (tag === "hr") return `${indent}---`;
  if (tag === "pre") {
    const code = el.textContent ?? "";
    return `${indent}\`\`\`\n${code}\n${indent}\`\`\``;
  }
  if (tag === "blockquote") {
    const inner = blockFromChildren(el, indent);
    return inner
      .split("\n")
      .map((line) => (line.trim() ? `> ${line}` : ">"))
      .join("\n");
  }
  if (tag === "ul" || tag === "ol") {
    const lines: string[] = [];
    let n = 1;
    for (const child of Array.from(el.children)) {
      if (child.tagName.toLowerCase() !== "li") continue;
      const prefix = tag === "ul" ? "- " : `${n++}. `;
      const nested = Array.from(child.children).filter((c) =>
        ["ul", "ol"].includes(c.tagName.toLowerCase()),
      );
      const inline = Array.from(child.childNodes)
        .filter((c) => !(c.nodeType === Node.ELEMENT_NODE && ["ul", "ol"].includes((c as HTMLElement).tagName.toLowerCase())))
        .map(inlineFromNode)
        .join("")
        .trim();
      lines.push(`${indent}${prefix}${inline}`);
      for (const sub of nested) {
        lines.push(blockFromNode(sub, `${indent}  `));
      }
    }
    return lines.join("\n");
  }
  if (tag === "div") {
    // ContentEditable often wraps paragraphs in divs.
    const hasBlockChildren = Array.from(el.children).some((c) =>
      /^(p|div|h[1-6]|ul|ol|blockquote|pre|hr|figure)$/.test(c.tagName.toLowerCase()),
    );
    if (hasBlockChildren) return blockFromChildren(el, indent);
    const text = Array.from(el.childNodes).map(inlineFromNode).join("").trim();
    return text ? `${indent}${text}` : "";
  }
  const inline = inlineFromNode(el).trim();
  return inline ? `${indent}${inline}` : "";
}

function blockFromChildren(el: Element, indent = ""): string {
  return Array.from(el.childNodes)
    .map((child) => blockFromNode(child, indent))
    .filter((part) => part.trim().length > 0)
    .join("\n\n");
}

/** The Markdown of one top-level node in the editor. */
export const nodeToMarkdown = (node: Node) =>
  blockFromNode(node)
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
