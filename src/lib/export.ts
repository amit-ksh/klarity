import "server-only";
import {
  AlignmentType,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { zipSync } from "fflate";
import { MARK, readMark } from "./citation-style";
import { parseEmbed } from "./embeds";
import type { ExportFigure, ExportFigures } from "./export-figures";
import type { Paper } from "./schemas";

/** An entry of the reference list, under the number the draft uses for it. */
export type ExportReference = { n: number; text: string };

type Block =
  | { kind: "h1"; text: string }
  | { kind: "h2"; text: string }
  | { kind: "h3"; text: string }
  | { kind: "p"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] }
  | { kind: "figure"; id: string; title: string };

const NO_FIGURES: ExportFigures = new Map();

/** Caption text after the number. */
const captionText = (f: ExportFigure) => [f.title.replace(/\.$/, ""), f.caption].filter(Boolean).join(". ");
const cellText = (v: string | number | null | undefined) => (v == null || v === "" ? "—" : String(v));
/** What to print for an embed that has no table or picture to show. */
const placeholder = (block: { title: string }, figure?: ExportFigure) =>
  figure
    ? `[${figure.label}. ${captionText(figure)}: the picture could not be included. Download it from the Figures tab.]`
    : `[Missing figure${block.title ? `: ${block.title}` : ""}]`;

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
    const embed = parseEmbed(line);
    if (embed) {
      flushParagraph();
      flushList();
      blocks.push({ kind: "figure", ...embed });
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
  const re = new RegExp(`(${MARK.source}|\\*\\*[^*]+\\*\\*|\\*[^*]+\\*|\`[^\`]+\`)`, "g");
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) runs.push(new TextRun(text.slice(last, m.index)));
    const token = m[0];
    if (m[3] !== undefined) {
      const { text: label, superscript } = readMark(token);
      runs.push(new TextRun({ text: label, superScript: superscript }));
    } else if (token.startsWith("**")) runs.push(new TextRun({ text: token.slice(2, -2), bold: true }));
    else if (token.startsWith("`"))
      runs.push(new TextRun({ text: token.slice(1, -1), font: "Courier New" }));
    else runs.push(new TextRun({ text: token.slice(1, -1), italics: true }));
    last = m.index + token.length;
  }
  if (last < text.length) runs.push(new TextRun(text.slice(last)));
  return runs.length ? runs : [new TextRun("")];
}

function docxFigure(block: { title: string }, figure?: ExportFigure): (Paragraph | Table)[] {
  const single = { line: 240 };
  if (!figure || (!figure.table && !figure.image)) {
    return [new Paragraph({ children: [new TextRun({ text: placeholder(block, figure), italics: true })] })];
  }
  const caption = new Paragraph({
    alignment: AlignmentType.CENTER,
    keepNext: Boolean(figure.table), // a table's caption sits above it
    spacing: { ...single, before: 120, after: figure.table ? 120 : 240 },
    children: [
      new TextRun({ text: `${figure.label}. `, bold: true, size: 20 }),
      new TextRun({ text: captionText(figure), size: 20 }),
    ],
  });
  if (figure.table) {
    const row = (cells: (string | number | null)[], header = false) =>
      new TableRow({
        tableHeader: header,
        cantSplit: true,
        children: cells.map(
          (cell) =>
            new TableCell({
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [
                new Paragraph({
                  spacing: { ...single, after: 0 },
                  children: [new TextRun({ text: cellText(cell), bold: header, size: 20 })],
                }),
              ],
            }),
        ),
      });
    const { columns, rows } = figure.table;
    return [
      caption,
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [row(columns, true), ...rows.map((r) => row(columns.map((_, i) => r[i] ?? null)))],
      }),
      new Paragraph({ text: "", spacing: { after: 160 } }),
    ];
  }
  const { data, type, width, height } = figure.image!;
  const scale = Math.min(1, 600 / width, 640 / height); // the printable area in pixels
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      keepNext: true,
      spacing: { ...single, before: 200, after: 80 },
      children: [
        new ImageRun({
          type,
          data,
          transformation: { width: Math.round(width * scale), height: Math.round(height * scale) },
          altText: { name: figure.label, title: figure.title, description: figure.caption || figure.title },
        }),
      ],
    }),
    caption,
  ];
}

/** Build a Word document from the manuscript markdown. */
export async function toDocx(
  markdown: string,
  title: string,
  figures: ExportFigures = NO_FIGURES,
): Promise<Buffer> {
  const blocks = parseBlocks(markdown);
  const children: (Paragraph | Table)[] = [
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
    } else if (block.kind === "figure") {
      children.push(...docxFigure(block, figures.get(block.id)));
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
    styles: {
      default: {
        document: {
          run: { font: "Times New Roman", size: 24, color: "000000" },
          paragraph: { spacing: { line: 480, after: 120 } },
        },
        heading1: {
          run: { font: "Times New Roman", size: 32, bold: true, color: "000000" },
          paragraph: { spacing: { before: 240, after: 120 } },
        },
        heading2: {
          run: { font: "Times New Roman", size: 28, bold: true, color: "000000" },
          paragraph: { spacing: { before: 240, after: 120 } },
        },
        heading3: {
          run: { font: "Times New Roman", size: 24, bold: true, color: "000000" },
          paragraph: { spacing: { before: 200, after: 100 } },
        },
        title: {
          run: { font: "Times New Roman", size: 32, bold: true, color: "000000" },
          paragraph: { spacing: { after: 240 } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ children: [PageNumber.CURRENT], font: "Times New Roman", size: 20 })],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });
  return Packer.toBuffer(doc);
}

/** Build a manuscript-formatted PDF (12 pt Times, double-spaced, 1-inch margins, page numbers). */
export async function toPdf(
  markdown: string,
  title: string,
  figures: ExportFigures = NO_FIGURES,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const size = 12;
  const margin = 72; // 1 inch
  const pageW = 595.28; // A4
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

  // Superscripts travel between control characters, which never appear in real text.
  const pieces = (text: string) =>
    text.split(/(\u0001[^\u0002]*\u0002)/).filter(Boolean).map((t) =>
      t[0] === "\u0001" ? { text: t.slice(1, -1), sup: true } : { text: t, sup: false },
    );
  const measure = (text: string, font: typeof regular, fontSize: number) =>
    pieces(text).reduce((w, p) => w + font.widthOfTextAtSize(p.text, p.sup ? fontSize * 0.65 : fontSize), 0);
  const marked = (text: string) =>
    text.replace(MARK, (token) => {
      const { text: label, superscript } = readMark(token);
      return superscript ? `\u0001${label}\u0002` : label;
    });

  const wrap = (text: string, font: typeof regular, fontSize: number, width: number) => {
    const words = pdfSafe(stripInline(marked(text))).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate, font, fontSize) > width && line) {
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
    opts: { spaceAfter?: number; indent?: number; lineSpacing?: number } = {},
  ) => {
    const lineHeight = fontSize * (opts.lineSpacing ?? 1.9);
    const indent = opts.indent ?? 0;
    for (const line of wrap(text, font, fontSize, maxWidth - indent)) {
      ensure(lineHeight);
      let x = margin + indent;
      for (const piece of pieces(line)) {
        const pieceSize = piece.sup ? fontSize * 0.65 : fontSize;
        page.drawText(piece.text, {
          x,
          y: y - fontSize + (piece.sup ? fontSize * 0.35 : 0),
          size: pieceSize,
          font,
          color: rgb(0.12, 0.12, 0.15),
        });
        x += font.widthOfTextAtSize(piece.text, pieceSize);
      }
      y -= lineHeight;
    }
    y -= opts.spaceAfter ?? 6;
  };

  const ink = rgb(0.12, 0.12, 0.15);
  const drawCaption = (figure: ExportFigure) =>
    drawLines(`${figure.label}. ${captionText(figure)}`, regular, 10, { spaceAfter: 12, lineSpacing: 1.35 });
  const captionHeight = (figure: ExportFigure) =>
    wrap(`${figure.label}. ${captionText(figure)}`, regular, 10, maxWidth).length * 13.5 + 12;

  const drawTable = (columns: string[], rows: (string | number | null)[][]) => {
    const fontSize = 9;
    const lineHeight = 11.5;
    const colWidth = maxWidth / columns.length;
    /** Wrap a cell, splitting words that are wider than the column. */
    const cellLines = (text: string, font: typeof regular) =>
      wrap(text, font, fontSize, colWidth - 8).flatMap((line) => {
        const out: string[] = [];
        let rest = line;
        while (font.widthOfTextAtSize(rest, fontSize) > colWidth - 8 && rest.length > 1) {
          let n = rest.length - 1;
          while (n > 1 && font.widthOfTextAtSize(rest.slice(0, n), fontSize) > colWidth - 8) n--;
          out.push(rest.slice(0, n));
          rest = rest.slice(n);
        }
        return [...out, rest];
      });
    const rule = (thickness: number) =>
      page.drawLine({ start: { x: margin, y }, end: { x: pageW - margin, y }, thickness, color: ink });
    const drawRow = (cells: string[], font: typeof regular) => {
      const lines = cells.map((c) => cellLines(c, font));
      const height = Math.max(...lines.map((l) => l.length)) * lineHeight + 6;
      if (y - height < margin) {
        newPage();
        // Repeat the header on the next page.
        if (font === regular) drawRow(columns, bold);
      }
      lines.forEach((cell, c) =>
        cell.forEach((line, i) =>
          page.drawText(line, {
            x: margin + c * colWidth + 4,
            y: y - 3 - fontSize - i * lineHeight,
            size: fontSize,
            font,
            color: ink,
          }),
        ),
      );
      y -= height;
      rule(font === bold ? 0.8 : 0.3);
    };
    ensure(60);
    rule(0.8);
    drawRow(columns, bold);
    for (const r of rows) drawRow(columns.map((_, i) => cellText(r[i])), regular);
    y -= 16;
  };

  const drawFigure = async (block: { title: string }, figure?: ExportFigure) => {
    if (figure?.table) {
      ensure(captionHeight(figure) + 60);
      drawCaption(figure);
      drawTable(figure.table.columns, figure.table.rows);
      return;
    }
    if (!figure?.image) {
      drawLines(placeholder(block, figure), regular, 10, { lineSpacing: 1.35, spaceAfter: 12 });
      return;
    }
    const { data, type } = figure.image;
    const picture = type === "png" ? await pdf.embedPng(data) : await pdf.embedJpg(data);
    const below = captionHeight(figure);
    const scale = Math.min(
      0.75, // screen pixels to points
      maxWidth / picture.width,
      (pageH - margin * 2 - below - 20) / picture.height,
    );
    const width = picture.width * scale;
    const height = picture.height * scale;
    ensure(height + below + 16);
    y -= 6;
    page.drawImage(picture, { x: margin + (maxWidth - width) / 2, y: y - height, width, height });
    y -= height + 10;
    drawCaption(figure);
  };

  drawLines(title, bold, 16, { spaceAfter: 18, lineSpacing: 1.4 });

  for (const block of parseBlocks(markdown)) {
    if (block.kind === "h1") {
      ensure(28);
      y -= 6;
      drawLines(block.text, bold, 14, { spaceAfter: 10, lineSpacing: 1.5 });
    } else if (block.kind === "h2") {
      ensure(24);
      y -= 4;
      drawLines(block.text, bold, 13, { spaceAfter: 8, lineSpacing: 1.5 });
    } else if (block.kind === "h3") {
      ensure(20);
      drawLines(block.text, bold, 12, { spaceAfter: 6, lineSpacing: 1.5 });
    } else if (block.kind === "p") {
      drawLines(block.text, regular, size);
    } else if (block.kind === "figure") {
      await drawFigure(block, figures.get(block.id));
    } else {
      block.items.forEach((item, i) => {
        const prefix = block.kind === "ol" ? `${i + 1}. ` : "• ";
        drawLines(prefix + item, block.kind === "ol" ? regular : mono, size, {
          indent: 18,
          spaceAfter: 2,
        });
      });
      y -= 4;
    }
  }

  // Centered page numbers in the footer.
  const pages = pdf.getPages();
  pages.forEach((pg, i) => {
    const label = String(i + 1);
    const width = regular.widthOfTextAtSize(label, 10);
    pg.drawText(label, {
      x: (pageW - width) / 2,
      y: 36,
      size: 10,
      font: regular,
      color: rgb(0.12, 0.12, 0.15),
    });
  });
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
    .replace(/\[(\d+)\]/g, "~[$1]")
    .replace(MARK, (token) => {
      const { text: label, superscript } = readMark(token);
      return superscript ? `\\textsuperscript{${label}}` : label.replace(/^~/, "");
    });
}

function latexFigure(block: { title: string }, figure?: ExportFigure): string {
  if (figure?.table) {
    const { columns, rows } = figure.table;
    const row = (cells: (string | number | null)[]) => `    ${cells.map((c) => escapeLatex(cellText(c))).join(" & ")} \\\\`;
    return [
      "\\begin{table}[htbp]",
      "  \\centering",
      `  \\caption{${escapeLatex(captionText(figure))}}`,
      // Shrink only tables that are wider than the text.
      "  \\resizebox{\\ifdim\\width>\\linewidth\\linewidth\\else\\width\\fi}{!}{%",
      `  \\begin{tabular}{${"l".repeat(columns.length)}}`,
      "    \\toprule",
      row(columns),
      "    \\midrule",
      ...rows.map((r) => row(columns.map((_, i) => r[i] ?? null))),
      "    \\bottomrule",
      "  \\end{tabular}}",
      "\\end{table}\n",
    ].join("\n");
  }
  if (figure?.image) {
    return [
      "\\begin{figure}[htbp]",
      "  \\centering",
      `  \\includegraphics[width=0.9\\linewidth,height=0.8\\textheight,keepaspectratio]{${figure.image.file}}`,
      `  \\caption{${escapeLatex(captionText(figure))}}`,
      "\\end{figure}\n",
    ].join("\n");
  }
  return `\\emph{${escapeLatex(placeholder(block, figure))}}\n`;
}

/** Portable Markdown: embeds become image links and Markdown tables. */
export function toMarkdownFile(markdown: string, figures: ExportFigures = NO_FIGURES): string {
  return markdown
    .replace(MARK, (token) => {
      const { text: label, superscript } = readMark(token);
      return superscript ? `<sup>${label}</sup>` : label;
    })
    .split("\n")
    .map((line) => {
      const embed = parseEmbed(line);
      if (!embed) return line;
      const figure = figures.get(embed.id);
      if (figure?.table) {
        const row = (cells: (string | number | null)[]) =>
          `| ${cells.map((c) => cellText(c).replace(/\|/g, "\\|").replace(/\n/g, " ")).join(" | ")} |`;
        const { columns, rows } = figure.table;
        return [
          `**${figure.label}.** ${captionText(figure)}`,
          "",
          row(columns),
          `|${" --- |".repeat(columns.length)}`,
          ...rows.map((r) => row(columns.map((_, i) => r[i] ?? null))),
        ].join("\n");
      }
      if (figure?.image) {
        return `![${figure.title.replace(/[[\]]/g, "")}](${figure.image.file})\n\n**${figure.label}.** ${captionText(figure)}`;
      }
      return `*${placeholder(embed, figure)}*`;
    })
    .join("\n");
}

/** Bundle a text export with its pictures; null when there are none to bundle. */
export function zipWithFigures(name: string, text: string, figures: ExportFigures): Uint8Array | null {
  const images = [...figures.values()].flatMap((f) => (f.image ? [f.image] : []));
  if (!images.length) return null;
  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = { [name]: new TextEncoder().encode(text) };
  for (const image of images) files[image.file] = [image.data, { level: 0 }]; // already compressed
  return zipSync(files);
}

/** Convert the manuscript markdown into a standalone LaTeX document. */
export function toLatex(markdown: string, title: string, figures: ExportFigures = NO_FIGURES): string {
  const blocks = parseBlocks(markdown);
  const lines: string[] = [
    "\\documentclass[12pt]{article}",
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage[T1]{fontenc}",
    "\\usepackage[margin=1in]{geometry}",
    "\\usepackage{mathptmx}",
    "\\usepackage{setspace}",
    "\\usepackage{lineno}",
    "\\usepackage{hyperref}",
    "\\usepackage{graphicx}",
    "\\usepackage{booktabs}",
    `\\title{${escapeLatex(title)}}`,
    "\\author{}",
    "\\date{\\today}",
    "",
    "\\begin{document}",
    "\\doublespacing",
    "\\linenumbers",
    "\\maketitle",
    "",
  ];
  for (const block of blocks) {
    if (block.kind === "h1") lines.push(`\\section*{${latexInline(block.text)}}`);
    else if (block.kind === "h2") lines.push(`\\subsection*{${latexInline(block.text)}}`);
    else if (block.kind === "h3") lines.push(`\\subsubsection*{${latexInline(block.text)}}`);
    else if (block.kind === "p") lines.push(`${latexInline(block.text)}\n`);
    else if (block.kind === "figure") lines.push(latexFigure(block, figures.get(block.id)));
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

/** Reference-manager interchange (Zotero, Mendeley, EndNote). */
export function toRis(papers: Paper[]): string {
  const oneLine = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
  return papers
    .map((p) => {
      const lines = ["TY  - JOUR", `TI  - ${oneLine(p.title)}`];
      for (const author of p.authors) if (author.trim()) lines.push(`AU  - ${oneLine(author)}`);
      if (p.year) lines.push(`PY  - ${p.year}`);
      if (p.venue) lines.push(`JO  - ${oneLine(p.venue)}`);
      if (p.url) lines.push(`UR  - ${oneLine(p.url)}`);
      lines.push("ER  - ");
      return lines.join("\r\n");
    })
    .join("\r\n\r\n");
}

const xmlEscape = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

function jatsFigure(block: { title: string }, figure?: ExportFigure): string {
  if (!figure || (!figure.table && !figure.image)) {
    return `<p>${xmlEscape(placeholder(block, figure))}</p>\n`;
  }
  const id = figure.label.toLowerCase().replace(/\s+/g, "-");
  const caption =
    `<label>${xmlEscape(figure.label)}</label><caption><title>${xmlEscape(figure.title)}</title>` +
    `${figure.caption ? `<p>${xmlEscape(figure.caption)}</p>` : ""}</caption>`;
  if (figure.table) {
    const { columns, rows } = figure.table;
    const cells = (tag: "th" | "td", values: (string | number | null)[]) =>
      `<tr>${values.map((v) => `<${tag}>${xmlEscape(cellText(v))}</${tag}>`).join("")}</tr>`;
    return (
      `<table-wrap id="${id}">${caption}<table><thead>${cells("th", columns)}</thead>` +
      `<tbody>${rows.map((r) => cells("td", columns.map((_, i) => r[i] ?? null))).join("")}</tbody></table></table-wrap>\n`
    );
  }
  return `<fig id="${id}">${caption}<graphic xlink:href="${figure.image!.file}"/></fig>\n`;
}

/** JATS 1.2 journal-submission XML built from the manuscript and library. */
export function toJatsXml(
  markdown: string,
  title: string,
  references: ExportReference[],
  figures: ExportFigures = NO_FIGURES,
): string {
  const inline = (text: string) =>
    xmlEscape(stripInline(text)).replace(MARK, (token) => {
      const { n, text: label, superscript } = readMark(token);
      const link = n ? `<xref ref-type="bibr" rid="ref-${n}">${label}</xref>` : label;
      return superscript ? `<sup>${link}</sup>` : link;
    });
  const blocks = parseBlocks(markdown);
  let body = "";
  let openSections = 0;
  for (const block of blocks) {
    if (block.kind === "h1" || block.kind === "h2" || block.kind === "h3") {
      const level = block.kind === "h1" ? 1 : block.kind === "h2" ? 2 : 3;
      while (openSections >= level) {
        body += "</sec>\n";
        openSections--;
      }
      body += `<sec><title>${inline(block.text)}</title>\n`;
      openSections++;
    } else if (block.kind === "p") {
      body += `<p>${inline(block.text)}</p>\n`;
    } else if (block.kind === "figure") {
      body += jatsFigure(block, figures.get(block.id));
    } else {
      const listType = block.kind === "ol" ? "order" : "bullet";
      body += `<list list-type="${listType}">\n`;
      for (const item of block.items) {
        body += `<list-item><p>${inline(item)}</p></list-item>\n`;
      }
      body += "</list>\n";
    }
  }
  while (openSections > 0) {
    body += "</sec>\n";
    openSections--;
  }

  const refs = references
    .map((r) => `      <ref id="ref-${r.n}"><mixed-citation>${xmlEscape(r.text)}</mixed-citation></ref>`)
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<article article-type="research-article" xmlns:xlink="http://www.w3.org/1999/xlink">
  <front>
    <journal-meta>
      <journal-title-group><journal-title></journal-title></journal-title-group>
    </journal-meta>
    <article-meta>
      <title-group><article-title>${xmlEscape(title)}</article-title></title-group>
    </article-meta>
  </front>
  <body>
${body}  </body>
  <back>
    <ref-list>
${refs}
    </ref-list>
  </back>
</article>
`;
}
