import "server-only";
import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

type Block =
  | { kind: "h1"; text: string }
  | { kind: "h2"; text: string }
  | { kind: "h3"; text: string }
  | { kind: "p"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] };

function parseBlocks(markdown: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { kind: "ul" | "ol"; items: string[] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ kind: "p", text: paragraph.join(" ") });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      blocks.push(list);
      list = null;
    }
  };

  for (const raw of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      blocks.push({
        kind: level === 1 ? "h1" : level === 2 ? "h2" : "h3",
        text: heading[2].trim(),
      });
      continue;
    }
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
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
    if (line.startsWith("> ")) {
      flushParagraph();
      flushList();
      blocks.push({ kind: "p", text: line.slice(2).trim() });
      continue;
    }
    flushList();
    paragraph.push(line.trim());
  }
  flushParagraph();
  flushList();
  return blocks;
}

const stripInline = (text: string) =>
  text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1");

/** pdf-lib's standard fonts use WinAnsi; transliterate common scientific symbols. */
function pdfSafe(text: string) {
  const map: Record<string, string> = {
    "α": "alpha", "β": "beta", "γ": "gamma", "δ": "delta", "ε": "epsilon", "η": "eta",
    "θ": "theta", "λ": "lambda", "μ": "mu", "π": "pi", "ρ": "rho", "σ": "sigma",
    "τ": "tau", "φ": "phi", "χ": "chi", "ψ": "psi", "ω": "omega",
    "²": "2", "³": "3", "¹": "1", "×": "x", "÷": "/", "±": "+/-", "≤": "<=", "≥": ">=",
    "→": "->", "←": "<-", "–": "-", "—": "-", "−": "-", "…": "...",
    "“": '"', "”": '"', "‘": "'", "’": "'", "•": "*", "·": "-", "≈": "~", "≠": "!=",
  };
  let out = "";
  for (const ch of text) {
    if (map[ch]) out += map[ch];
    else if (ch.charCodeAt(0) <= 0xff) out += ch;
    else out += "?";
  }
  return out;
}

function inlineRuns(text: string): TextRun[] {
  const runs: TextRun[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) runs.push(new TextRun(text.slice(last, m.index)));
    const token = m[0];
    if (token.startsWith("**")) runs.push(new TextRun({ text: token.slice(2, -2), bold: true }));
    else if (token.startsWith("`"))
      runs.push(new TextRun({ text: token.slice(1, -1), font: "Courier New" }));
    else runs.push(new TextRun({ text: token.slice(1, -1), italics: true }));
    last = m.index + token.length;
  }
  if (last < text.length) runs.push(new TextRun(text.slice(last)));
  return runs.length ? runs : [new TextRun("")];
}

/** Build a Word document from the manuscript markdown. */
export async function toDocx(markdown: string, title: string): Promise<Buffer> {
  const blocks = parseBlocks(markdown);
  const children: Paragraph[] = [
    new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
  ];
  for (const block of blocks) {
    if (block.kind === "h1" || block.kind === "h2" || block.kind === "h3") {
      const level =
        block.kind === "h1"
          ? HeadingLevel.HEADING_1
          : block.kind === "h2"
            ? HeadingLevel.HEADING_2
            : HeadingLevel.HEADING_3;
      children.push(new Paragraph({ children: inlineRuns(block.text), heading: level }));
    } else if (block.kind === "p") {
      children.push(new Paragraph({ children: inlineRuns(block.text), spacing: { after: 160 } }));
    } else {
      block.items.forEach((item, i) => {
        children.push(
          new Paragraph({
            children: inlineRuns(block.kind === "ol" ? `${i + 1}. ${item}` : item),
            bullet: block.kind === "ul" ? { level: 0 } : undefined,
            spacing: { after: 80 },
          }),
        );
      });
    }
  }
  const doc = new Document({
    creator: "Klarity",
    title,
    sections: [{ properties: {}, children }],
  });
  return Packer.toBuffer(doc);
}

/** Build a simple PDF from the manuscript markdown using pdf-lib. */
export async function toPdf(markdown: string, title: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const size = 11;
  const margin = 56;
  const pageW = 595.28;
  const pageH = 841.89;
  const maxWidth = pageW - margin * 2;
  let page = pdf.addPage([pageW, pageH]);
  let y = pageH - margin;

  const newPage = () => {
    page = pdf.addPage([pageW, pageH]);
    y = pageH - margin;
  };
  const ensure = (needed: number) => {
    if (y - needed < margin) newPage();
  };

  const wrap = (text: string, font: typeof regular, fontSize: number, width: number) => {
    const words = pdfSafe(stripInline(text)).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) > width && line) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  };

  const drawLines = (
    text: string,
    font: typeof regular,
    fontSize: number,
    opts: { spaceAfter?: number; indent?: number } = {},
  ) => {
    const lineHeight = fontSize * 1.45;
    const indent = opts.indent ?? 0;
    for (const line of wrap(text, font, fontSize, maxWidth - indent)) {
      ensure(lineHeight);
      page.drawText(line, {
        x: margin + indent,
        y: y - fontSize,
        size: fontSize,
        font,
        color: rgb(0.12, 0.12, 0.15),
      });
      y -= lineHeight;
    }
    y -= opts.spaceAfter ?? 6;
  };

  drawLines(title, bold, 20, { spaceAfter: 14 });

  for (const block of parseBlocks(markdown)) {
    if (block.kind === "h1") {
      ensure(28);
      y -= 6;
      drawLines(block.text, bold, 16, { spaceAfter: 8 });
    } else if (block.kind === "h2") {
      ensure(24);
      y -= 4;
      drawLines(block.text, bold, 14, { spaceAfter: 6 });
    } else if (block.kind === "h3") {
      ensure(20);
      drawLines(block.text, bold, 12, { spaceAfter: 4 });
    } else if (block.kind === "p") {
      drawLines(block.text, regular, size);
    } else {
      block.items.forEach((item, i) => {
        const prefix = block.kind === "ol" ? `${i + 1}. ` : "• ";
        drawLines(prefix + item, block.kind === "ol" ? regular : mono, size, {
          indent: 12,
          spaceAfter: 2,
        });
      });
      y -= 4;
    }
  }
  return pdf.save();
}

function escapeLatex(text: string) {
  return text
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([&%$#_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}");
}

function latexInline(text: string) {
  return escapeLatex(text)
    .replace(/\*\*([^*]+)\*\*/g, "\\textbf{$1}")
    .replace(/\*([^*]+)\*/g, "\\emph{$1}")
    .replace(/`([^`]+)`/g, "\\texttt{$1}")
    .replace(/\[(\d+)\]/g, "~[$1]");
}

/** Convert the manuscript markdown into a standalone LaTeX document. */
export function toLatex(markdown: string, title: string): string {
  const blocks = parseBlocks(markdown);
  const lines: string[] = [
    "\\documentclass[11pt]{article}",
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage{hyperref}",
    "\\usepackage{graphicx}",
    "\\usepackage{booktabs}",
    `\\title{${escapeLatex(title)}}`,
    "\\author{}",
    "\\date{\\today}",
    "",
    "\\begin{document}",
    "\\maketitle",
    "",
  ];
  for (const block of blocks) {
    if (block.kind === "h1") lines.push(`\\section*{${latexInline(block.text)}}`);
    else if (block.kind === "h2") lines.push(`\\subsection*{${latexInline(block.text)}}`);
    else if (block.kind === "h3") lines.push(`\\subsubsection*{${latexInline(block.text)}}`);
    else if (block.kind === "p") lines.push(`${latexInline(block.text)}\n`);
    else if (block.kind === "ul") {
      lines.push("\\begin{itemize}");
      for (const item of block.items) lines.push(`  \\item ${latexInline(item)}`);
      lines.push("\\end{itemize}\n");
    } else {
      lines.push("\\begin{enumerate}");
      for (const item of block.items) lines.push(`  \\item ${latexInline(item)}`);
      lines.push("\\end{enumerate}\n");
    }
  }
  lines.push("\\end{document}", "");
  return lines.join("\n");
}
