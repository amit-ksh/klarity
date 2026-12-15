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

/** Simple APA-style reference for one paper. */
export function toApa(paper: Paper) {
  const authors =
    paper.authors.length > 3
      ? `${clean(paper.authors[0])} et al.`
      : paper.authors.map(clean).join(", ");
  const year = paper.year ?? "n.d.";
  const venue = paper.venue ? ` ${clean(paper.venue)}.` : "";
  const url = paper.url ? ` ${paper.url}` : "";
  return `${authors} (${year}). ${clean(paper.title)}.${venue}${url}`.replace(/\s+/g, " ").trim();
}

export const CITATION_STYLES = ["apa", "mla", "chicago", "vancouver", "harvard"] as const;
export type CitationStyle = (typeof CITATION_STYLES)[number];

/** Split "First Last" into { last, initials }. */
function nameParts(name: string) {
  const parts = clean(name).split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { last: parts[0] ?? "", initials: "" };
  const last = parts[parts.length - 1];
  const initials = parts
    .slice(0, -1)
    .map((p) => `${p[0]?.toUpperCase()}.`)
    .join(" ");
  return { last, initials };
}

function invertedName(name: string) {
  const { last, initials } = nameParts(name);
  return initials ? `${last}, ${initials}` : last;
}

function authorList(paper: Paper, style: CitationStyle) {
  const names = paper.authors.map(clean);
  if (!names.length) return "";
  if (style === "vancouver") {
    return names
      .slice(0, 6)
      .map((n) => {
        const { last, initials } = nameParts(n);
        return `${last} ${initials.replace(/[.\s]/g, "")}`.trim();
      })
      .join(", ");
  }
  if (names.length > 3) return `${invertedName(names[0])} et al.`;
  if (style === "mla" && names.length === 2) {
    return `${invertedName(names[0])}, and ${names[1]}`;
  }
  if (names.length === 1) return invertedName(names[0]);
  const first = invertedName(names[0]);
  const rest = names.slice(1).map((n) => clean(n));
  if (style === "apa") {
    return `${first}, ${rest.map((n) => {
      const { last, initials } = nameParts(n);
      return `${initials} ${last}`;
    }).join(", ")}`;
  }
  return `${first}, ${rest.join(", ")}`;
}

/** Format a reference in the chosen citation style. */
export function formatCitation(paper: Paper, style: CitationStyle = "apa") {
  const authors = authorList(paper, style);
  const year = paper.year ?? "n.d.";
  const title = clean(paper.title);
  const venue = clean(paper.venue);
  const url = paper.url ? ` ${paper.url}` : "";
  let out: string;
  switch (style) {
    case "mla":
      out = `${authors}. “${title}.”${venue ? ` ${venue},` : ""} ${year}.${url}`;
      break;
    case "chicago":
      out = `${authors}. “${title}.”${venue ? ` ${venue}` : ""} (${year}).${url}`;
      break;
    case "vancouver":
      out = `${authors}. ${title}.${venue ? ` ${venue}.` : ""} ${year}.${url}`;
      break;
    case "harvard":
      out = `${authors} (${year}) ‘${title}’,${venue ? ` ${venue}.` : ""}${url}`;
      break;
    default:
      out = `${authors} (${year}). ${title}.${venue ? ` ${venue}.` : ""}${url}`;
  }
  return out.replace(/\s+/g, " ").replace(/\s+\./g, ".").trim();
}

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
