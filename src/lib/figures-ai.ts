import "server-only";
import { z } from "zod";
import { llmEnabled, llmJson } from "./ai/client";
import { parseTabularText } from "./data-analysis";
import { lookupPubchem } from "./pubchem";
import {
  ChartSpecSchema,
  TableSpecSchema,
  type ChartSpec,
  type DatasetAnalysis,
  type TableSpec,
} from "./schemas";

/** A user-fixable problem with the input (shown as-is in the UI). */
export class FigureInputError extends Error {}

export type GenerateKind = "diagram" | "molecule" | "chart" | "table";

export type GeneratedFigure = {
  /** Storage kind — "diagram" is stored as "mermaid" for backward compatibility. */
  kind: "mermaid" | "molecule" | "chart" | "table";
  source: string;
  title: string;
  caption: string;
  engine: "llm" | "heuristic" | "pubchem";
};

export type GenerateFigureArgs = {
  kind: GenerateKind;
  input: string;
  instruction?: string;
  existing?: string;
  dataset?: DatasetAnalysis | null;
};

/* ───────────────────────── shared helpers ───────────────────────── */

function cleanCell(value: string | undefined) {
  return (value ?? "").trim();
}

function toNumber(value: string): number | null {
  const s = value.trim();
  if (!s) return null;
  const cleaned = s.replace(/,/g, "").replace(/%$/, "");
  if (!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Make column names unique and non-empty. */
function normalizeHeaders(raw: string[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((h, i) => {
    const base = cleanCell(h).slice(0, 60) || `column_${i + 1}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}_${count}`;
  });
}

/** Turn parsed rows (header + data) into typed columns and records. */
function tableFromRows(rows: string[][], maxRows = 200, maxCols = 12) {
  const headers = normalizeHeaders((rows[0] ?? []).slice(0, maxCols));
  if (!headers.length) return null;
  const dataRows = rows.slice(1, maxRows + 1);
  if (!dataRows.length) return null;
  const records: Record<string, string | number | null>[] = dataRows.map((row) => {
    const record: Record<string, string | number | null> = {};
    headers.forEach((header, i) => {
      const raw = cleanCell(row[i]);
      if (raw === "") {
        record[header] = null;
        return;
      }
      const n = toNumber(raw);
      record[header] = n ?? raw.slice(0, 200);
    });
    return record;
  });
  const numericColumns = headers.filter((header) => {
    const values = records.map((r) => r[header]).filter((v) => v !== null && v !== "");
    if (!values.length) return false;
    const nums = values.filter((v) => typeof v === "number").length;
    return nums >= Math.max(1, Math.ceil(values.length * 0.8));
  });
  return { headers, records, numericColumns };
}

function recordsToCsv(columns: string[], records: Record<string, string | number | null>[]) {
  const escape = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map(escape).join(",")];
  for (const r of records) lines.push(columns.map((c) => escape(r[c])).join(","));
  return lines.join("\n");
}

function safeJsonLength(spec: ChartSpec) {
  return JSON.stringify(spec).length;
}

/* ───────────────────────── molecules ───────────────────────── */

const SMILES_TOKEN = /^(?:Cl|Br|[BCNOPSFIbcnops]|[0-9@+\-\[\]\(\)\\\/\.=#$:%])+$/;
const REACTION_RE =
  /\b(reacts?|reaction|synthesi[sz]e[sd]?|synthesis|produces?|converts?|forms?|yields?|gives?|decompos\w*|hydrolysis|oxid\w*|reduc\w*|esterification|neutrali[sz]\w*)\b|>>|->|→/i;

export function looksLikeSmiles(value: string): boolean {
  const s = value.trim();
  if (!s || s.length > 500 || /\s/.test(s)) return false;
  if (!SMILES_TOKEN.test(s)) return false;
  return /[BCNOPSFIbcnops]/.test(s);
}

/** "Draw the structure of ibuprofen" → "ibuprofen" */
function compoundQuery(input: string): string {
  return input
    .trim()
    .replace(
      /^(?:please\s+)?(?:draw|show|create|make|generate|give me|find|look up)?\s*(?:the\s+)?(?:chemical\s+|molecular\s+)?(?:structure|molecule|formula)?\s*(?:of|for)?\s*/i,
      "",
    )
    .replace(/\s+(?:chemical\s+)?(?:structure|molecule|molecular structure|formula)$/i, "")
    .replace(/[.?!]+$/, "")
    .trim();
}

const MoleculeLLMSchema = z.object({
  title: z.string().max(120).default("Molecule"),
  caption: z.string().max(400).default(""),
  smiles: z.string().min(1).max(500),
});

const MOLECULE_SYSTEM = [
  "You are a cheminformatics assistant for a research writing app.",
  "Turn the user's plain-language request into valid SMILES that can be drawn with smiles-drawer.",
  "For a single compound return its isomeric SMILES (for example aspirin is CC(=O)Oc1ccccc1C(=O)O).",
  "For a reaction or synthesis return reaction SMILES in the form reactants>>products, joining multiple molecules with '.' (for example aspirin hydrolysis is CC(=O)Oc1ccccc1C(=O)O.O>>CC(=O)O.Oc1ccccc1).",
  "Use only standard SMILES characters: letters, digits, parentheses, brackets, @, +, -, =, #, $, :, %, ., /, \\.",
  "Never invent a compound that does not exist. Put a short title in `title`, a one-sentence scientific caption in `caption`, and the SMILES in `smiles`.",
].join(" ");

async function moleculeWithLlm(prompt: string, existing?: string): Promise<GeneratedFigure> {
  if (!llmEnabled()) {
    throw new FigureInputError(
      "AI structure generation is not available right now. Enter a compound name (looked up on PubChem) or paste a SMILES string.",
    );
  }
  let result;
  try {
    result = await llmJson({
      schema: MoleculeLLMSchema,
      system: MOLECULE_SYSTEM,
      user: [
        existing ? `Existing SMILES: ${existing}` : "",
        prompt,
      ]
        .filter(Boolean)
        .join("\n\n"),
      temperature: 0.1,
      maxTokens: 700,
    });
  } catch {
    throw new FigureInputError(
      "The AI could not create a structure right now. Try a compound name or CAS number instead.",
    );
  }
  const smiles = (result?.smiles ?? "").trim().replace(/\s+/g, "");
  const isReaction = smiles.includes(">>");
  const valid = isReaction
    ? smiles.split(">>").every((part) => part === "" || part.split(">")[0].split(".").every((s) => looksLikeSmiles(s) || s === ""))
    : looksLikeSmiles(smiles);
  if (!result || !valid) {
    throw new FigureInputError(
      "The AI could not build a valid chemical structure from that description. Try naming the compound or describing it more specifically.",
    );
  }
  return {
    kind: "molecule",
    source: smiles,
    title: result.title?.trim() || "Molecule",
    caption: result.caption?.trim() || "",
    engine: "llm",
  };
}

async function generateMolecule(input: string, instruction?: string, existing?: string): Promise<GeneratedFigure> {
  const raw = input.trim();
  const change = (instruction ?? "").trim();

  if (!raw && !change) {
    throw new FigureInputError("Enter a compound name, paste a SMILES string, or describe a reaction.");
  }

  // Editing an existing structure: a pasted SMILES or compound name replaces it directly;
  // any other change request goes to the model with the current structure as context.
  if (existing && change) {
    if (looksLikeSmiles(change)) {
      return { kind: "molecule", source: change, title: "Molecule", caption: "", engine: "heuristic" };
    }
    if (!REACTION_RE.test(change)) {
      const q = compoundQuery(change);
      if (q && q.length <= 120) {
        try {
          const match = await lookupPubchem(q);
          if (match) {
            return {
              kind: "molecule",
              source: match.smiles,
              title: match.title,
              caption: `Molecular structure of ${match.title}${match.formula ? ` (${match.formula})` : ""}.`,
              engine: "pubchem",
            };
          }
        } catch {
          /* fall through to the AI path */
        }
      }
    }
    return moleculeWithLlm(change, existing);
  }

  // A pasted SMILES string is used directly.
  if (raw && looksLikeSmiles(raw)) {
    return { kind: "molecule", source: raw, title: "Molecule", caption: "", engine: "heuristic" };
  }

  // Reaction descriptions need the model.
  if (REACTION_RE.test(raw) || raw.includes(">>")) {
    return moleculeWithLlm(raw);
  }

  // A compound name: PubChem first (no AI needed, exact structures).
  const query = compoundQuery(raw);
  if (query && query.length <= 120) {
    try {
      const match = await lookupPubchem(query);
      if (match) {
        return {
          kind: "molecule",
          source: match.smiles,
          title: match.title,
          caption: `Molecular structure of ${match.title}${match.formula ? ` (${match.formula})` : ""}.`,
          engine: "pubchem",
        };
      }
    } catch {
      /* fall through to the AI path */
    }
  }

  // Otherwise describe → AI builds the structure.
  if (llmEnabled()) return moleculeWithLlm(raw);

  throw new FigureInputError(
    query
      ? `No PubChem compound found for “${query}”. Try a compound name, CAS number or SMILES string.`
      : "Could not find that compound. Try a compound name, CAS number or SMILES string.",
  );
}

/* ───────────────────────── diagrams (stored as Mermaid) ───────────────────────── */

const DIAGRAM_STARTERS = [
  "flowchart",
  "graph",
  "sequenceDiagram",
  "classDiagram",
  "stateDiagram-v2",
  "stateDiagram",
  "erDiagram",
  "mindmap",
  "journey",
  "gantt",
  "pie",
  "timeline",
  "quadrantChart",
  "gitGraph",
];

function sanitizeMermaid(text: string): string | null {
  let s = text
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .trim()
    .replace(/^```[a-zA-Z]*\s*/, "")
    .replace(/```\s*$/, "")
    .trim();
  const firstLine = s.split("\n")[0].trim();
  if (!DIAGRAM_STARTERS.some((k) => firstLine === k || firstLine.startsWith(`${k} `))) return null;
  if (s.length > 6000) s = s.slice(0, 6000);
  return s;
}

function escapeMermaidLabel(value: string) {
  return value
    .replace(/["\[\]{}()<>|`]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/** Build a Mermaid flowchart from plain text (edges, numbered steps, bullets or lines). */
function heuristicDiagram(input: string, title: string): string | null {
  const lines = input
    .split("\n")
    .map((l) => l.replace(/\t/g, "  ").trimEnd())
    .filter((l) => l.trim() !== "");
  if (!lines.length) return null;

  const arrow = /\s*(?:-->|->|=>|→)\s*/;

  // 1 · Relationships: "A -> B -> C"
  const edgeLines = lines.filter((l) => arrow.test(l) && !/^[-*•]\s/.test(l.trim()));
  if (edgeLines.length) {
    const ids = new Map<string, string>();
    const idFor = (label: string) => {
      const key = label.toLowerCase();
      let id = ids.get(key);
      if (!id) {
        id = `N${ids.size}`;
        ids.set(key, id);
      }
      return id;
    };
    const out = ["flowchart TD"];
    for (const line of edgeLines) {
      const parts = line
        .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "")
        .split(arrow)
        .map((p) => p.replace(/^\[(.*)\]$/, "$1").trim())
        .filter(Boolean);
      for (let i = 0; i < parts.length - 1; i++) {
        const a = escapeMermaidLabel(parts[i]);
        const b = escapeMermaidLabel(parts[i + 1]);
        if (!a || !b) continue;
        out.push(`  ${idFor(a)}["${a}"] --> ${idFor(b)}["${b}"]`);
      }
    }
    if (out.length > 1) return out.join("\n");
  }

  // 2 · Numbered steps: "1. ..." → top-down flow
  const numbered = lines
    .map((l) => l.trim().match(/^(?:\d+[.)]|step\s*\d+\s*[:.)-]?)\s*(.+)$/i)?.[1])
    .filter((v): v is string => Boolean(v && v.trim()));
  if (numbered.length >= 2) {
    const labels = numbered.map(escapeMermaidLabel).filter(Boolean);
    const out = ["flowchart TD"];
    labels.forEach((label, i) => {
      out.push(`  N${i}["${label}"]`);
      if (i > 0) out.push(`  N${i - 1} --> N${i}`);
    });
    return out.join("\n");
  }

  // 3 · Bullets: nested → mind map, flat → root branching out
  const bulletLines = lines.filter((l) => /^\s*[-*•]\s+/.test(l));
  if (bulletLines.length >= 2) {
    const nested = bulletLines.some((l) => /^\s{2,}[-*•]\s+/.test(l));
    if (nested) {
      const root = escapeMermaidLabel(title || "Overview") || "Overview";
      const out = ["mindmap", `  root((${root}))`];
      for (const line of bulletLines) {
        const indent = (line.match(/^\s*/)?.[0].length ?? 0);
        const label = escapeMermaidLabel(line.replace(/^\s*[-*•]\s+/, ""));
        if (!label) continue;
        const depth = Math.min(3, Math.max(0, Math.floor(indent / 2)));
        out.push(`${"  ".repeat(depth + 2)}${label}`);
      }
      return out.join("\n");
    }
    const root = escapeMermaidLabel(title || "Overview") || "Overview";
    const out = ["flowchart TD", `  R["${root}"]`];
    bulletLines.forEach((line, i) => {
      const label = escapeMermaidLabel(line.replace(/^\s*[-*•]\s+/, ""));
      if (!label) return;
      out.push(`  B${i}["${label}"]`);
      out.push(`  R --> B${i}`);
    });
    if (out.length > 2) return out.join("\n");
  }

  // 4 · Plain lines or sentences → chain
  const parts = lines
    .flatMap((l) => l.split(/;\s*/))
    .map((l) => escapeMermaidLabel(l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "")))
    .filter(Boolean);
  if (parts.length >= 2) {
    const out = ["flowchart TD"];
    parts.forEach((label, i) => {
      out.push(`  N${i}["${label}"]`);
      if (i > 0) out.push(`  N${i - 1} --> N${i}`);
    });
    return out.join("\n");
  }

  return null;
}

const DiagramLLMSchema = z.object({
  title: z.string().max(120).default(""),
  caption: z.string().max(400).default(""),
  mermaid: z.string().min(1).max(8000),
});

const DIAGRAM_SYSTEM = [
  "You turn a researcher's plain-language request into a clear, compact Mermaid diagram.",
  "Pick the best diagram type for the request: `flowchart TD` or `flowchart LR` for processes, workflows and architectures; `sequenceDiagram` for interactions over time; `erDiagram` for data models; `classDiagram` for classes; `stateDiagram-v2` for state machines; `mindmap` for themes and hierarchies; `pie` for proportions; `timeline` for chronology.",
  "Keep node labels short (2-6 words) and readable. Do not add HTML, custom CSS, classDef styling, click handlers, or markdown fences.",
  "Start the source directly with the diagram keyword (for example `flowchart TD`).",
  "Put the Mermaid source in `mermaid`, a short figure title in `title`, and a one-sentence caption in `caption`.",
].join(" ");

async function diagramWithLlm(input: string, instruction?: string, existing?: string): Promise<GeneratedFigure> {
  if (!llmEnabled()) {
    const text = [input.trim(), (instruction ?? "").trim()].filter(Boolean).join("\n");
    const heuristic = text ? heuristicDiagram(text, titleFromText(text)) : null;
    if (heuristic) {
      return {
        kind: "mermaid",
        source: heuristic,
        title: titleFromText(text),
        caption: "",
        engine: "heuristic",
      };
    }
    throw new FigureInputError(
      existing
        ? "AI diagram updates are not available right now. Paste the steps or relationships you want instead (one per line, e.g. A -> B -> C)."
        : "Add a few steps or relationships, one per line (for example “Question → Search → Review”), so a diagram can be built.",
    );
  }
  let result;
  try {
    result = await llmJson({
      schema: DiagramLLMSchema,
      system: DIAGRAM_SYSTEM,
      user: [
        existing ? `Existing Mermaid diagram:\n${existing}` : "",
        input ? `What the diagram should show:\n${input}` : "",
        instruction ? `Requested change:\n${instruction}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      temperature: 0.2,
      maxTokens: 1600,
    });
  } catch {
    if (existing) {
      throw new FigureInputError("The AI could not update the diagram right now. Try again in a moment.");
    }
    return diagramFromHeuristic(input, instruction);
  }
  const mermaid = result ? sanitizeMermaid(result.mermaid) : null;
  if (!result || !mermaid) {
    if (existing) {
      throw new FigureInputError("The AI could not update the diagram. Try describing the change differently.");
    }
    const fallback = heuristicDiagram(input, result?.title ?? "");
    if (fallback) {
      return {
        kind: "mermaid",
        source: fallback,
        title: result?.title?.trim() || titleFromText(input),
        caption: result?.caption?.trim() || "",
        engine: "heuristic",
      };
    }
    throw new FigureInputError(
      "The AI could not build a diagram from that description. Add a few concrete steps or relationships and try again.",
    );
  }
  return {
    kind: "mermaid",
    source: mermaid,
    title: result.title?.trim() || titleFromText(input),
    caption: result.caption?.trim() || "",
    engine: "llm",
  };
}

function titleFromText(input: string) {
  const first = input.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  if (/(?:-->|->|=>|→)/.test(first)) return "Diagram";
  const cleaned = first.replace(/^(?:[-*•]|\d+[.)])\s*/, "");
  return cleaned.length > 60 ? `${cleaned.slice(0, 57)}…` : cleaned || "Diagram";
}

function diagramFromHeuristic(input: string, instruction?: string): GeneratedFigure {
  const text = [input.trim(), (instruction ?? "").trim()].filter(Boolean).join("\n");
  if (!text) throw new FigureInputError("Describe the diagram you want to create.");
  const title = titleFromText(input || (instruction ?? ""));
  const source = heuristicDiagram(text, title);
  if (!source) {
    throw new FigureInputError(
      "Add a few steps or relationships, one per line (for example “Question → Search → Review”), so a diagram can be built.",
    );
  }
  return { kind: "mermaid", source, title, caption: "", engine: "heuristic" };
}

async function generateDiagram(input: string, instruction?: string, existing?: string): Promise<GeneratedFigure> {
  const raw = input.trim();
  const change = (instruction ?? "").trim();
  if (!raw && !change) throw new FigureInputError("Describe the diagram you want to create.");
  if (existing && !change && !raw) return diagramWithLlm("", change, existing);
  if (existing && change) return diagramWithLlm(raw, change, existing);
  if (existing && raw) return diagramWithLlm(raw, undefined, existing);
  return diagramWithLlm(raw, change);
}

/* ───────────────────────── charts ───────────────────────── */

const ChartLLMSchema = z.object({
  title: z.string().max(120).default(""),
  caption: z.string().max(400).default(""),
  type: z.enum(["bar", "line", "scatter"]).catch("bar"),
  x: z.string(),
  y: z.string(),
});

const CHART_SYSTEM = [
  "You choose the best simple chart for a researcher's data.",
  "You are given the column names, which columns are numeric, a small sample of rows, and the user's request.",
  "Return `type` as one of bar, line or scatter; `x` as an existing column name for the horizontal axis; `y` as an existing numeric column name for the vertical axis.",
  "Use bar for comparing categories or counts, line for trends over an ordered or time axis, scatter for the relationship between two numeric columns.",
  "Never invent column names. Put a short figure title in `title` and a one-sentence caption in `caption`.",
].join(" ");

function pickChartHeuristic(columns: string[], numericColumns: string[], instruction: string) {
  const lower = instruction.toLowerCase();
  const mentioned = (cols: string[]) => cols.find((c) => lower.includes(c.toLowerCase()));
  const type: ChartSpec["type"] = /\b(line|trend|over time|time series|growth|decline)\b/.test(lower)
    ? "line"
    : /\b(scatter|correlat\w*|relationship|xy|x-y)\b/.test(lower)
      ? "scatter"
      : "bar";

  // "line chart of Accuracy by Year" / "Accuracy vs Year": the first name is the value (y), the second the axis (x).
  let y: string | undefined;
  let x: string | undefined;
  const byMatch = lower.match(
    /([a-z0-9_][a-z0-9_ %-]*?)\s+(?:by|vs\.?|versus|over|against)\s+([a-z0-9_][a-z0-9_ %-]*)/,
  );
  if (byMatch) {
    y = numericColumns.find((c) => byMatch[1].includes(c.toLowerCase()));
    x = columns.find((c) => c !== y && byMatch[2].includes(c.toLowerCase()));
  }

  if (!y) {
    const defaultX = columns.find((c) => !numericColumns.includes(c)) ?? columns[0];
    y =
      mentioned(numericColumns) ??
      numericColumns.find((c) => c !== defaultX) ??
      numericColumns[0];
  }
  const xCandidates = columns.filter((c) => c !== y);
  if (!x) {
    x =
      mentioned(xCandidates) ??
      xCandidates.find((c) => !numericColumns.includes(c)) ??
      xCandidates[0] ??
      columns[0] ??
      y;
  }
  return { type, x, y };
}

async function chooseChart(
  columns: string[],
  numericColumns: string[],
  sampleRows: Record<string, string | number | null>[],
  instruction: string,
): Promise<{ type: ChartSpec["type"]; x: string; y: string; title: string; caption: string; engine: "llm" | "heuristic" }> {
  const heuristic = pickChartHeuristic(columns, numericColumns, instruction);
  if (!llmEnabled()) {
    return {
      ...heuristic,
      title: `${heuristic.y} by ${heuristic.x}`,
      caption: `Chart of ${heuristic.y} by ${heuristic.x}.`,
      engine: "heuristic",
    };
  }
  try {
    const result = await llmJson({
      schema: ChartLLMSchema,
      system: CHART_SYSTEM,
      user: [
        `Columns: ${columns.join(", ")}`,
        `Numeric columns: ${numericColumns.join(", ")}`,
        `Sample rows (JSON): ${JSON.stringify(sampleRows.slice(0, 8))}`,
        instruction ? `User request: ${instruction}` : "User request: choose a clear default chart.",
      ].join("\n"),
      temperature: 0.1,
      maxTokens: 500,
    });
    if (result && columns.includes(result.x) && numericColumns.includes(result.y)) {
      return {
        type: result.type,
        x: result.x,
        y: result.y,
        title: result.title?.trim() || `${result.y} by ${result.x}`,
        caption: result.caption?.trim() || `Chart of ${result.y} by ${result.x}.`,
        engine: "llm",
      };
    }
  } catch {
    /* fall back to the heuristic choice */
  }
  return {
    ...heuristic,
    title: `${heuristic.y} by ${heuristic.x}`,
    caption: `Chart of ${heuristic.y} by ${heuristic.x}.`,
    engine: "heuristic",
  };
}

async function generateChart(input: string, instruction: string | undefined, dataset: DatasetAnalysis | null | undefined): Promise<GeneratedFigure> {
  const text = input.trim();
  const ask = (instruction ?? "").trim();

  // 1 · Data pasted directly into the figure.
  if (text) {
    const parsed = parseTabularText(text);
    if (parsed.length >= 2 && parsed[0].length >= 1) {
      const table = tableFromRows(parsed, 200, 12);
      if (!table) {
        throw new FigureInputError("The pasted data needs a header row and at least one data row.");
      }
      if (!table.numericColumns.length) {
        throw new FigureInputError(
          "The pasted data needs at least one numeric column to plot a chart. Check that numbers use a dot for decimals.",
        );
      }
      const choice = await chooseChart(table.headers, table.numericColumns, table.records, ask);
      let rows = table.records;
      let spec: ChartSpec = { type: choice.type, x: choice.x, y: choice.y, rows };
      while (rows.length > 1 && safeJsonLength(spec) > 18_000) {
        rows = rows.slice(0, Math.max(1, Math.floor(rows.length * 0.8)));
        spec = { ...spec, rows };
      }
      const checked = ChartSpecSchema.parse(spec);
      return {
        kind: "chart",
        source: JSON.stringify(checked),
        title: choice.title,
        caption: choice.caption,
        engine: choice.engine,
      };
    }
  }

  // 2 · No pasted data: chart the project dataset when one exists.
  if (dataset && (dataset.sample?.length || dataset.preview.length)) {
    const columns = dataset.columns.map((c) => c.name);
    const numeric = dataset.numeric.map((n) => n.column);
    if (numeric.length) {
      const rows = (dataset.sample ?? dataset.preview) as Record<string, string | number | null>[];
      const choice = await chooseChart(columns, numeric, rows, ask);
      const spec = ChartSpecSchema.parse({ type: choice.type, x: choice.x, y: choice.y });
      return {
        kind: "chart",
        source: JSON.stringify(spec),
        title: choice.title,
        caption: `${choice.caption} Data: ${dataset.filename}.`,
        engine: choice.engine,
      };
    }
  }

  throw new FigureInputError(
    "Paste your data first — one row per line with columns separated by commas or tabs — so a chart can be built.",
  );
}

/* ───────────────────────── tables ───────────────────────── */

const TableLLMSchema = z.object({
  ok: z.boolean().default(true),
  error: z.string().max(300).optional(),
  title: z.string().max(120).default(""),
  caption: z.string().max(400).default(""),
  columns: z.array(z.string().min(1).max(60)).min(1).max(12).default(["Column"]),
  rows: z.array(z.array(z.union([z.string().max(200), z.number(), z.null()]))).max(100).default([]),
});

const TABLE_SYSTEM = [
  "You turn a researcher's text into a clean table that can be shown as a scientific table figure.",
  "If the text already contains tabular data (rows of values), extract it faithfully.",
  "If the text describes results in prose, extract only values actually stated in the text into sensible columns (for example Study, Year, Sample size, Outcome, Effect).",
  "Never invent or estimate values that are not in the text. If the text contains no usable data, return ok=false with a short reason.",
  "Return `ok`, `columns` (column names), `rows` (each row is an array aligned with columns), a short `title`, and a one-sentence `caption`.",
].join(" ");

function tableFromLlmResult(result: z.infer<typeof TableLLMSchema>): GeneratedFigure {
  const columns = result.columns.slice(0, 12).map((c, i) => cleanCell(c).slice(0, 60) || `column_${i + 1}`);
  const rows = result.rows.slice(0, 100).map((row) => {
    const cells = row.slice(0, columns.length).map((v) => {
      if (typeof v === "number") return v;
      const s = cleanCell(v ?? undefined);
      return s === "" ? null : s.slice(0, 200);
    });
    while (cells.length < columns.length) cells.push(null);
    return cells;
  });
  if (!rows.length) {
    throw new FigureInputError("The AI found no rows to put in the table. Paste the data directly instead.");
  }
  const spec: TableSpec = TableSpecSchema.parse({ columns, rows });
  return {
    kind: "table",
    source: JSON.stringify(spec),
    title: result.title?.trim() || "Table",
    caption: result.caption?.trim() || "",
    engine: "llm",
  };
}

async function generateTable(input: string, instruction?: string): Promise<GeneratedFigure> {
  const text = input.trim();
  const ask = (instruction ?? "").trim();
  if (!text && !ask) {
    throw new FigureInputError(
      "Paste your table data — rows with columns separated by commas or tabs, or a table copied from Excel, Sheets or a paper.",
    );
  }

  // 1 · Pasted tabular text is parsed deterministically.
  if (text) {
    const parsed = parseTabularText(text);
    if (parsed.length >= 2 && parsed[0].length >= 1) {
      const table = tableFromRows(parsed, 100, 12);
      if (table) {
        const rows = table.records.map((r) => table.headers.map((h) => r[h]));
        const spec = TableSpecSchema.parse({ columns: table.headers, rows });
        return {
          kind: "table",
          source: JSON.stringify(spec),
          title: ask && ask.length <= 60 ? ask : "Table",
          caption: `Table with ${rows.length} row${rows.length === 1 ? "" : "s"} and ${table.headers.length} column${table.headers.length === 1 ? "" : "s"}.`,
          engine: "heuristic",
        };
      }
    }
  }

  // 2 · Prose → let the AI extract the table.
  if (!llmEnabled()) {
    throw new FigureInputError(
      "Paste rows with columns separated by commas or tabs (or a table copied from Excel, Sheets or a paper).",
    );
  }
  let result;
  try {
    result = await llmJson({
      schema: TableLLMSchema,
      system: TABLE_SYSTEM,
      user: [text, ask ? `Request: ${ask}` : ""].filter(Boolean).join("\n\n"),
      temperature: 0.1,
      maxTokens: 1800,
    });
  } catch {
    throw new FigureInputError("The AI could not build the table right now. Paste the rows directly instead.");
  }
  if (!result || !result.ok) {
    throw new FigureInputError(
      result?.error?.trim() || "No table data was found in that text. Paste the rows directly instead.",
    );
  }
  return tableFromLlmResult(result);
}

/* ───────────────────────── entry point ───────────────────────── */

export async function generateFigure(args: GenerateFigureArgs): Promise<GeneratedFigure> {
  const input = args.input.trim();
  const instruction = (args.instruction ?? "").trim();
  const existing = args.existing?.trim() || undefined;

  switch (args.kind) {
    case "diagram":
      return generateDiagram(input, instruction, existing);
    case "molecule":
      return generateMolecule(input, instruction, existing);
    case "chart":
      return generateChart(input, instruction, args.dataset);
    case "table":
      return generateTable(input, instruction);
  }
}

/** CSV preview of a chart/table figure's current data, for the edit box. */
export function figureDataCsv(source: string, dataset: DatasetAnalysis | null | undefined): string {
  try {
    const parsed = JSON.parse(source) as Partial<ChartSpec> & Partial<TableSpec>;
    if (Array.isArray(parsed.columns) && Array.isArray(parsed.rows)) {
      const spec = parsed as TableSpec;
      const records = spec.rows.map((row) => {
        const r: Record<string, string | number | null> = {};
        spec.columns.forEach((c, i) => (r[c] = row[i] ?? null));
        return r;
      });
      return recordsToCsv(spec.columns, records);
    }
    if (Array.isArray(parsed.rows) && parsed.rows.length) {
      const columns = Object.keys(parsed.rows[0]);
      return recordsToCsv(columns, parsed.rows as Record<string, string | number | null>[]);
    }
    if (dataset && (dataset.sample?.length || dataset.preview.length)) {
      const columns = dataset.columns.map((c) => c.name);
      return recordsToCsv(columns, (dataset.sample ?? dataset.preview) as Record<string, string | number | null>[]);
    }
  } catch {
    /* ignore malformed source */
  }
  return "";
}
