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

/** Parse a BibTeX file/string into references. Tolerant of braces and quoted values. */
export function parseBibtex(text: string): ImportedReference[] {
  const refs: ImportedReference[] = [];
  const entryRe = /@\w+\s*\{\s*[^,]+,\s*([\s\S]*?)\n\s*\}/g;
  let match: RegExpExecArray | null;
  while ((match = entryRe.exec(text))) {
    const body = match[1];
    const fields: Record<string, string> = {};
    const fieldRe = /(\w+)\s*=\s*(\{([\s\S]*?)\}|"([^"]*)"|([^,\n]+))/g;
    let f: RegExpExecArray | null;
    while ((f = fieldRe.exec(body))) {
      fields[f[1].toLowerCase()] = (f[3] ?? f[4] ?? f[5] ?? "").replace(/[{}]/g, "").trim();
    }
    const title = fields.title;
    if (!title) continue;
    const authors = (fields.author ?? "")
      .split(/\s+and\s+/i)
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
  let current: Record<string, string[]> = {};
  const flush = () => {
    const title = current.TI?.[0] ?? current.T1?.[0];
    if (title) {
      const yearRaw = current.PY?.[0] ?? current.Y1?.[0] ?? "";
      const yearNum = Number(yearRaw.match(/\d{4}/)?.[0]);
      refs.push({
        title: clean(title),
        abstract: current.AB?.[0] ?? "",
        year: Number.isFinite(yearNum) && yearNum > 0 ? yearNum : null,
        authors: (current.AU ?? current.A1 ?? []).map(normalizeAuthor).filter(Boolean),
        venue: current.JO?.[0] ?? current.JF?.[0] ?? current.T2?.[0] ?? null,
        url: current.UR?.[0] ?? (current.DO?.[0] ? `https://doi.org/${current.DO[0]}` : null),
      });
    }
    current = {};
  };
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9]{2})\s*-\s?(.*)$/);
    if (!m) continue;
    const [, tag, value] = m;
    if (tag === "ER") {
      flush();
      continue;
    }
    (current[tag] ??= []).push(value.trim());
  }
  flush();
  return refs;
}
