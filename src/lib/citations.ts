import { formatReference, type CitationStyle } from "./citation-style";
import type { Paper } from "./schemas";

const clean = (s: string | null | undefined) => (s ?? "").replace(/[{}]/g, "").trim();

function bibtexKey(paper: Paper) {
  const first = paper.authors[0]?.split(/\s+/).pop() ?? "unknown";
  return `${first}${paper.year ?? "nd"}${paper.id.replace(/[^a-zA-Z0-9]/g, "").slice(-6)}`;
}

/** One BibTeX entry per paper. */
export function toBibtex(papers: Paper[]) {
  return papers
    .map(
      (paper) => `@article{${bibtexKey(paper)},
  title = {${clean(paper.title)}},
  author = {${paper.authors.map(clean).join(" and ")}},
  year = {${paper.year ?? "n.d."}},
  journal = {${clean(paper.venue)}},
  url = {${paper.url ?? ""}}
}`,
    )
    .join("\n\n");
}

/** A reference in the chosen style, as plain text. */
export const formatCitation = (paper: Paper, style: CitationStyle = "apa") =>
  formatReference(paper, style).replace(/\*/g, "");
export const toApa = (paper: Paper) => formatCitation(paper, "apa");

/* ───────────────────────── Reference import ───────────────────────── */

export type ImportedReference = {
  title: string;
  abstract: string;
  year: number | null;
  authors: string[];
  venue: string | null;
  url: string | null;
};

function normalizeAuthor(raw: string) {
  const value = clean(raw);
  if (value.includes(",")) {
    const [last, first] = value.split(",", 2).map((s) => s.trim());
    return [first, last].filter(Boolean).join(" ");
  }
  return value;
}

const FIELDS = ["title", "author", "year", "abstract", "journal", "booktitle", "publisher", "url", "doi"];
const MAX_FIELD = 50_000;
/** Broken entries skipped before giving up on a file. */
const MAX_BROKEN = 50;

/**
 * Read `@type{key, name = value, …}` from `at`. Goes through the text once and counts braces,
 * so nested ones are kept together and no input can make it slow. null if it never ends.
 */
function readEntry(text: string, at: number): { fields: Map<string, string>; end: number } | null {
  const fields = new Map<string, string>();
  const skip = (chars: RegExp) => {
    while (at < text.length && chars.test(text[at])) at++;
  };
  const word = () => {
    const from = at;
    skip(/[\w-]/);
    return text.slice(from, at);
  };
  at++; // the @
  word();
  skip(/\s/);
  if (text[at] !== "{") return { fields, end: at };
  at++;
  skip(/[^,}]/); // the key
  for (;;) {
    skip(/[\s,]/);
    if (at >= text.length) return null;
    if (text[at] === "}") return { fields, end: at + 1 };
    const name = word().toLowerCase();
    skip(/\s/);
    if (!name || text[at] !== "=") {
      // Not a field. Move on, at least by one character.
      at++;
      skip(/[^,}]/);
      continue;
    }
    at++;
    skip(/\s/);
    const quote = text[at] === '"';
    const from = at;
    if (quote || text[at] === "{") {
      let depth = 0;
      for (; ; at++) {
        if (at >= text.length || at - from > MAX_FIELD) return null;
        if (text[at] === "{") depth++;
        else if (text[at] === "}") depth--;
        if (depth === 0 && (!quote || (at > from && text[at] === '"'))) break;
      }
      at++;
    } else skip(/[^,}\n]/);
    if (!fields.has(name)) fields.set(name, text.slice(quote ? from + 1 : from, quote ? at - 1 : at).replace(/[{}]/g, "").trim());
  }
}

/** Parse a BibTeX file/string into references. Tolerant of braces and quoted values. */
export function parseBibtex(text: string): ImportedReference[] {
  const refs: ImportedReference[] = [];
  let broken = 0;
  for (let at = text.indexOf("@"); at !== -1; at = text.indexOf("@", at)) {
    const entry = readEntry(text, at);
    if (!entry) {
      // Carry on with the next entry that starts on a line of its own.
      const next = text.indexOf("\n@", at);
      if (next === -1 || ++broken > MAX_BROKEN) break;
      at = next + 1;
      continue;
    }
    at = Math.max(entry.end, at + 1);
    const fields = Object.fromEntries(FIELDS.map((name) => [name, entry.fields.get(name)]));
    const title = fields.title;
    if (!title) continue;
    const authors = (fields.author ?? "")
      .replace(/\s+/g, " ")
      .split(/ and /i)
      .map(normalizeAuthor)
      .filter(Boolean);
    const yearNum = Number((fields.year ?? "").match(/\d{4}/)?.[0]);
    refs.push({
      title,
      abstract: fields.abstract ?? "",
      year: Number.isFinite(yearNum) && yearNum > 0 ? yearNum : null,
      authors,
      venue: fields.journal ?? fields.booktitle ?? fields.publisher ?? null,
      url: fields.url ?? (fields.doi ? `https://doi.org/${fields.doi}` : null),
    });
  }
  return refs;
}

/** Parse an RIS file/string into references. */
export function parseRis(text: string): ImportedReference[] {
  const refs: ImportedReference[] = [];
  let current = new Map<string, string[]>();
  const first = (tag: string) => current.get(tag)?.[0];
  const flush = () => {
    const title = first("TI") ?? first("T1");
    if (title) {
      const yearRaw = first("PY") ?? first("Y1") ?? "";
      const yearNum = Number(yearRaw.match(/\d{4}/)?.[0]);
      refs.push({
        title: clean(title),
        abstract: first("AB") ?? "",
        year: Number.isFinite(yearNum) && yearNum > 0 ? yearNum : null,
        authors: (current.get("AU") ?? current.get("A1") ?? []).map(normalizeAuthor).filter(Boolean),
        venue: first("JO") ?? first("JF") ?? first("T2") ?? null,
        url: first("UR") ?? (first("DO") ? `https://doi.org/${first("DO")}` : null),
      });
    }
    current = new Map();
  };
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9]{2})\s*-\s?(.*)$/);
    if (!m) continue;
    const [, tag, value] = m;
    if (tag === "ER") {
      flush();
      continue;
    }
    const values = current.get(tag);
    if (values) values.push(value.trim());
    else current.set(tag, [value.trim()]);
  }
  flush();
  return refs;
}
