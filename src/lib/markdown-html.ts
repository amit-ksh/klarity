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

export function markdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let paragraph: string[] = [];
  let list: { kind: "ul" | "ol"; items: string[] } | null = null;
  let inCode = false;
  let codeLines: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      out.push(`<p>${inlineMarkdownToHtml(paragraph.join(" "))}</p>`);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      out.push(
        `<${list.kind}>${list.items.map((item) => `<li>${inlineMarkdownToHtml(item)}</li>`).join("")}</${list.kind}>`,
      );
      list = null;
    }
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^```/.test(line.trim())) {
      if (inCode) {
        out.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        codeLines = [];
        inCode = false;
      } else {
        flushAll();
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(raw);
      continue;
    }
    if (!line.trim()) {
      flushAll();
      continue;
    }
    const embed = parseEmbed(line);
    if (embed) {
      flushAll();
      out.push(figureBlockHtml(embed.id, embed.title));
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      flushAll();
      const level = heading[1].length;
      out.push(`<h${level}>${inlineMarkdownToHtml(heading[2].trim())}</h${level}>`);
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushAll();
      out.push("<hr>");
      continue;
    }
    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      if (!list || list.kind !== "ul") {
        flushList();
        list = { kind: "ul", items: [] };
      }
      list.items.push(bullet[1].trim());
      continue;
    }
    const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ordered) {
      flushParagraph();
      if (!list || list.kind !== "ol") {
        flushList();
        list = { kind: "ol", items: [] };
      }
      list.items.push(ordered[1].trim());
      continue;
    }
    const quote = line.match(/^>\s?(.*)$/);
    if (quote) {
      flushAll();
      out.push(`<blockquote>${inlineMarkdownToHtml(quote[1].trim())}</blockquote>`);
      continue;
    }
    flushList();
    paragraph.push(line.trim());
  }
  if (inCode) out.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
  flushAll();
  return out.join("");
}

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

/** Read the editor's live DOM; embedded drawings are skipped, so this stays fast. */
export function elementToMarkdown(root: Element): string {
  return blockFromChildren(root)
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}
