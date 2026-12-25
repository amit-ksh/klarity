import type { Paper } from "./schemas";

/**
 * Citation styles. Drafts always store citations as [n]; a style is applied when the
 * draft is shown or exported, so it can be changed or removed without touching the text.
 */
export const STYLES = {
  apa: { label: "APA", kind: "author" },
  mla: { label: "MLA", kind: "author" },
  chicago: { label: "Chicago", kind: "author" },
  harvard: { label: "Harvard", kind: "author" },
  vancouver: { label: "Vancouver", kind: "number" },
  ieee: { label: "IEEE", kind: "number" },
  ama: { label: "AMA", kind: "superscript" },
  nature: { label: "Nature", kind: "superscript" },
} as const;
export type CitationStyle = keyof typeof STYLES;
export const CITATION_STYLES = Object.keys(STYLES) as [CitationStyle, ...CitationStyle[]];

/* ── names ── */

type Name = { family: string; given: string[] };
const GROUP =
  /\b(organi[sz]ation|group|consortium|collaboration|collaborators|committee|association|society|institute|university|team|network|agency|ministry|council|foundation)\b/i;
const PARTICLE = /^(van|von|der|den|de|del|della|di|da|dos|du|la|le|ter|ten|bin|ibn|al|el)$/i;
const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i;
// The formatters add emphasis with asterisks, so none may come from the data.
const clean = (s: string | null | undefined) => (s ?? "").replace(/[{}*]/g, "").replace(/\s+/g, " ").trim();

function parseName(raw: string): Name {
  const name = clean(raw);
  if (GROUP.test(name)) return { family: name, given: [] };
  if (name.includes(",")) {
    const [family, given = ""] = name.split(",", 2).map((s) => s.trim());
    return { family, given: given.split(" ").filter(Boolean) };
  }
  const parts = name.split(" ").filter(Boolean);
  if (parts.length < 2) return { family: name, given: [] };
  let end = parts.length;
  if (end > 2 && SUFFIX.test(parts[end - 1])) end--;
  let start = end - 1;
  while (start > 1 && PARTICLE.test(parts[start - 1])) start--;
  return { family: parts.slice(start, end).join(" "), given: parts.slice(0, start) };
}

/** "Jean-Luc M." → "J.-L. M." */
const initials = (n: Name, dot = ".", gap = " ") =>
  n.given
    .map((g) =>
      g
        .split("-")
        .filter(Boolean)
        .map((p) => p[0].toUpperCase() + dot)
        .join(dot ? "-" : ""),
    )
    .join(gap);
const inverted = (n: Name) => (n.given.length ? `${n.family}, ${initials(n)}` : n.family);
const natural = (n: Name) => [...n.given, n.family].join(" ");
const invertedFull = (n: Name) => (n.given.length ? `${n.family}, ${n.given.join(" ")}` : n.family);

function join(names: string[], last: string, two = last) {
  if (names.length < 2) return names.join("");
  if (names.length === 2) return names.join(two);
  return `${names.slice(0, -1).join(", ")}${last}${names.at(-1)}`;
}

function authors(names: Name[], style: CitationStyle): string {
  switch (style) {
    case "apa":
      return names.length > 20
        ? `${names.slice(0, 19).map(inverted).join(", ")}, … ${inverted(names.at(-1)!)}`
        : join(names.map(inverted), ", & ");
    case "harvard":
      return names.length > 3 ? `${inverted(names[0])} et al.` : join(names.map(inverted), " and ");
    case "mla":
      if (names.length > 2) return `${invertedFull(names[0])}, et al.`;
      return join(names.map((n, i) => (i ? natural(n) : invertedFull(n))), ", and ");
    case "chicago": {
      const shown = names.length > 10 ? names.slice(0, 7) : names;
      const list = shown.map((n, i) => (i ? natural(n) : invertedFull(n)));
      return names.length > 10 ? `${list.join(", ")}, et al.` : join(list, ", and ");
    }
    case "ieee": {
      const list = names.map((n) => [initials(n), n.family].filter(Boolean).join(" "));
      return names.length > 6 ? `${list[0]} et al.` : join(list, ", and ", " and ");
    }
    case "nature": {
      const list = names.map(inverted);
      return names.length > 5 ? `${list[0]} et al.` : join(list, " & ");
    }
    default: {
      // Vancouver and AMA: "Smith JA"
      const list = names.map((n) => [n.family, initials(n, "", "")].filter(Boolean).join(" "));
      const [max, keep] = style === "ama" ? [6, 3] : [6, 6];
      return names.length > max ? `${list.slice(0, keep).join(", ")}, et al` : list.join(", ");
    }
  }
}

/** One reference, with *italics*. `yearSuffix` tells apart works by the same authors in one year. */
export function formatReference(paper: Paper, style: CitationStyle, yearSuffix = ""): string {
  const by = authors(paper.authors.map(parseName).filter((n) => n.family), style);
  const year = `${paper.year ?? "n.d."}${yearSuffix && !paper.year ? "-" : ""}${yearSuffix}`;
  const title = clean(paper.title).replace(/\.$/, "");
  const stop = /[?!]$/.test(title) ? "" : ".";
  const venue = clean(paper.venue);
  const url = clean(paper.url);
  const lead = (text: string, end = ".") => (text ? `${text}${text.endsWith(".") ? "" : end} ` : "");
  let out: string;
  switch (style) {
    case "mla":
      out = `${lead(by)}“${title}${stop}” ${venue ? `*${venue}*, ` : ""}${year}${url ? `, ${url}` : ""}.`;
      break;
    case "chicago":
      out = `${lead(by)}${year}. “${title}${stop}” ${venue ? `*${venue}*. ` : ""}${url ? `${url}.` : ""}`;
      break;
    case "harvard":
      out = `${by ? `${by} ` : ""}(${year}) ‘${title}’${venue ? `, *${venue}*` : ""}.${url ? ` Available at: ${url}.` : ""}`;
      break;
    case "vancouver":
      out = `${lead(by)}${title}${stop} ${venue ? `${venue}. ` : ""}${year}.${url ? ` Available from: ${url}` : ""}`;
      break;
    case "ama":
      out = `${lead(by)}${title}${stop} ${venue ? `*${venue}*. ` : ""}${year}.${url ? ` ${url}` : ""}`;
      break;
    case "ieee":
      out = `${by ? `${by}, ` : ""}“${title}${stop ? "," : ""}” ${venue ? `*${venue}*, ` : ""}${year}.${url ? ` [Online]. Available: ${url}` : ""}`;
      break;
    case "nature":
      out = `${lead(by)}${title}${stop} ${venue ? `*${venue}* ` : ""}(${year}).${url ? ` ${url}` : ""}`;
      break;
    default:
      out = `${by ? `${by} ` : ""}(${year}). ${title}${stop} ${venue ? `*${venue}*. ` : ""}${url}`;
  }
  return out.replace(/\s+/g, " ").replace(/n\.d\.\.(?!\.)/g, "n.d.").trim();
}

/* ── which source each number means ── */

export type Reference = { n: number; paperId: string };
const HEADING = /^##\s+(?:\d+\.?\s+)?references\s*$/i;
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** The lines of the draft's own reference list. */
function referenceSection(markdown: string) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const heading = lines.findIndex((l) => HEADING.test(l.trim()));
  if (heading < 0) return null;
  let end = lines.findIndex((l, i) => i > heading && /^#{1,2}\s/.test(l));
  if (end < 0) end = lines.length;
  return { lines, start: heading + 1, end };
}

/**
 * Map citation numbers to papers. The draft's own list decides, because papers added to
 * the library later would shift any numbering worked out afterwards. `stored` fills in
 * for drafts without a list.
 */
export function resolveReferences(markdown: string, stored: Reference[] | undefined, papers: Paper[]): Reference[] {
  const section = referenceSection(markdown);
  const byTitle = papers
    .map((p) => ({ id: p.id, key: letters(p.title) }))
    .filter((p) => p.key)
    .sort((a, b) => b.key.length - a.key.length);
  const found = new Map<number, string>();
  for (const line of section?.lines.slice(section.start, section.end) ?? []) {
    const match = line.match(/^\s*(?:\[(\d+)\]|(\d+)[.)])\s+(.*)$/);
    const text = match && letters(match[3]);
    const paper = text && byTitle.find((p) => text.includes(p.key));
    if (match && paper) found.set(Number(match[1] ?? match[2]), paper.id);
  }
  if (found.size) return [...found].map(([n, paperId]) => ({ n, paperId })).sort((a, b) => a.n - b.n);
  return stored?.length ? stored : papers.map((p, i) => ({ n: i + 1, paperId: p.id }));
}

/* ── citation marks ── */

/*
 * A styled citation is carried through the text as a mark holding its original number and
 * the words to show. Private-use characters keep it apart from anything an author types.
 */
const [OPEN, OPEN_SUP, MID, CLOSE] = ["\uE000", "\uE001", "\uE002", "\uE003"];
export const MARK = new RegExp(`[${OPEN}${OPEN_SUP}](\\d*)${MID}([^${CLOSE}]*)${CLOSE}`, "g");
export type Mark = { n: number | null; text: string; superscript: boolean };
export const readMark = (token: string): Mark => ({
  superscript: token[0] === OPEN_SUP,
  n: Number(token.slice(1, token.indexOf(MID))) || null,
  text: token.slice(token.indexOf(MID) + 1, -1),
});
const mark = (n: number, text: string, sup = false) => `${sup ? OPEN_SUP : OPEN}${n || ""}${MID}${text}${CLOSE}`;
/** Drop the marks and keep their words, for plain-text uses. */
export const plainCitations = (text: string) => text.replace(MARK, "$2");

// [1], [1, 3-5] and runs like [1][2]; not [1](link).
const GROUPED = String.raw`\[\d{1,3}(?:\s*[,;–-]\s*\d{1,3})*\](?!\()`;
const CLUSTER = new RegExp(`([ \\u00a0]*)(${GROUPED}(?:[ ,]*${GROUPED})*)([.,]?)`, "g");

function numbersIn(cluster: string): number[] {
  const out: number[] = [];
  for (const [, inner] of cluster.matchAll(/\[([^\]]+)\]/g)) {
    for (const part of inner.split(/[,;]/)) {
      const [from, to = from] = part.split(/[–-]/).map((n) => Number(n.trim()));
      for (let n = from; n <= Math.min(to, from + 100); n++) out.push(n);
    }
  }
  return [...new Set(out)];
}

export type StyledDraft = {
  /** the whole draft with marks and a formatted reference list */
  markdown: string;
  /** style one block of the draft, for editors that render it piece by piece */
  block: (markdown: string) => string;
};

export function styleDraft(
  markdown: string,
  references: Reference[],
  papers: Paper[],
  style: CitationStyle | null | undefined,
): StyledDraft {
  if (!style) return { markdown, block: (b) => b };
  const byId = new Map(papers.map((p) => [p.id, p]));
  const paperOf = new Map(references.flatMap((r) => (byId.has(r.paperId) ? [[r.n, byId.get(r.paperId)!] as const] : [])));
  const section = referenceSection(markdown);
  const bodyLines = section
    ? [...section.lines.slice(0, section.start - 1), ...section.lines.slice(section.end)]
    : markdown.split("\n");
  const skip = (line: string) => /^!\[/.test(line.trim());

  // Cited works in order of first appearance. Numbers that match no paper are left alone.
  const cited: number[] = [];
  for (const line of bodyLines) {
    if (skip(line)) continue;
    for (const [, , cluster] of line.matchAll(CLUSTER))
      for (const n of numbersIn(cluster)) if (paperOf.has(n) && !cited.includes(n)) cited.push(n);
  }

  const kind = STYLES[style].kind;
  const names = new Map(cited.map((n) => [n, paperOf.get(n)!.authors.map(parseName).filter((x) => x.family)]));
  const shortTitle = (n: number) => {
    const words = clean(paperOf.get(n)!.title).split(" ");
    return `${words.slice(0, 4).join(" ")}${words.length > 4 ? "…" : ""}`;
  };
  const shortNames = (n: number) => {
    const family = names.get(n)!.map((x) => x.family);
    if (!family.length) return `“${shortTitle(n)}”`;
    const limit = style === "harvard" || style === "chicago" ? 3 : 2;
    if (family.length > limit) return `${family[0]} et al.`;
    return join(family, style === "apa" ? " & " : " and ");
  };

  /* Same authors and year: 2024a, 2024b… in title order. */
  const suffix = new Map<number, string>();
  const groups = new Map<string, number[]>();
  for (const n of cited) {
    const key = style === "mla" ? shortNames(n) : `${shortNames(n)}|${paperOf.get(n)!.year}`;
    groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  const byTitle = (a: number, b: number) => clean(paperOf.get(a)!.title).localeCompare(clean(paperOf.get(b)!.title));
  // Numbered styles need no letters: the number already tells the works apart.
  for (const group of kind === "author" ? groups.values() : []) {
    if (group.length > 1) group.sort(byTitle).forEach((n, i) => suffix.set(n, String.fromCharCode(97 + (i % 26))));
  }
  const yearOf = (n: number) => {
    const { year } = paperOf.get(n)!;
    return `${year ?? "n.d."}${suffix.has(n) ? `${year ? "" : "-"}${suffix.get(n)}` : ""}`;
  };

  /* Order of the list: alphabetical, or as cited. */
  const sortKey = (n: number) =>
    `${names.get(n)!.map((x) => `${x.family} ${x.given.join(" ")}`).join(" ") || clean(paperOf.get(n)!.title)} ${paperOf.get(n)!.year ?? 9999}${suffix.get(n) ?? ""}`;
  const ordered = kind === "author" ? [...cited].sort((a, b) => sortKey(a).localeCompare(sortKey(b))) : cited;
  const position = new Map(ordered.map((n, i) => [n, i + 1]));

  function numeric(known: number[]) {
    const sup = kind === "superscript";
    const sorted = [...known].sort((a, b) => position.get(a)! - position.get(b)!);
    const plain = (text: string) => (sup ? mark(0, text, true) : text);
    const one = (n: number) => mark(n, style === "ieee" ? `[${position.get(n)}]` : String(position.get(n)), sup);
    const parts: string[] = [];
    for (let i = 0; i < sorted.length; ) {
      let j = i;
      while (j + 1 < sorted.length && position.get(sorted[j + 1])! === position.get(sorted[j])! + 1) j++;
      if (j - i >= 2) parts.push(`${one(sorted[i])}${plain("–")}${one(sorted[j])}`);
      else for (let k = i; k <= j; k++) parts.push(one(sorted[k]));
      i = j + 1;
    }
    const list = parts.join(plain(style === "ieee" ? ", " : ","));
    return style === "vancouver" ? `(${list})` : list;
  }

  function authorDate(known: number[], before: string) {
    const label = (n: number) => {
      if (style === "mla") return suffix.has(n) && names.get(n)!.length ? `${shortNames(n)}, “${shortTitle(n)}”` : shortNames(n);
      return `${shortNames(n)}${style === "chicago" ? " " : ", "}${yearOf(n)}`;
    };
    // "Smith et al. [3] found": the name is already in the sentence.
    const [first] = known;
    const family = names.get(first)![0]?.family;
    const named =
      family && known.length === 1 && style !== "mla"
        ? new RegExp(`${family.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:,? et al\\.?| and colleagues| (?:and|&) \\p{Lu}[\\p{L}-]+)?$`, "u")
        : null;
    if (named?.test(before.trimEnd())) return `(${mark(first, yearOf(first))})`;
    const sorted = [...known].sort((a, b) => position.get(a)! - position.get(b)!);
    return `(${sorted.map((n) => mark(n, label(n))).join("; ")})`;
  }

  const styleLine = (line: string) =>
    skip(line)
      ? line
      : line.replace(CLUSTER, (whole, gap: string, cluster: string, stop: string, at: number) => {
          const all = numbersIn(cluster);
          const known = all.filter((n) => position.has(n));
          if (!known.length) return whole;
          const unknown = all.filter((n) => !position.has(n)).map((n) => `[${n}]`).join("");
          // Superscripts sit after a full stop or comma, with no space before them.
          if (kind === "superscript") return `${stop}${numeric(known)}${unknown && ` ${unknown}`}`;
          const text = kind === "number" ? numeric(known) : authorDate(known, line.slice(0, at));
          return `${gap}${text}${unknown && ` ${unknown}`}${stop}`;
        });
  const styleText = (text: string) => text.split("\n").map(styleLine).join("\n");

  if (!section) return { markdown: styleText(markdown), block: styleText };

  const rawList = section.lines.slice(section.start, section.end);
  // Entries that match no paper in the library can't be formatted, but must not disappear.
  const unmatched = rawList.filter((l) => {
    const m = l.match(/^\s*(?:\[(\d+)\]|(\d+)[.)])\s/);
    return m && !paperOf.has(Number(m[1] ?? m[2]));
  });
  const entries = ordered.map((n) => formatReference(paperOf.get(n)!, style, style === "mla" ? "" : suffix.get(n)));
  const list = [
    ...(kind === "author" ? entries.flatMap((e) => [e, ""]) : [...entries.map((e, i) => `${i + 1}. ${e}`), ""]),
    ...(unmatched.length ? ["Not in the library:", "", ...unmatched.flatMap((l) => [l.replace(/^\s*(\d+)[.)]\s+/, "[$1] ").trim(), ""])] : []),
  ].join("\n");
  const rawText = rawList.join("\n").trim();
  return {
    markdown: [
      styleText(section.lines.slice(0, section.start).join("\n")),
      "",
      list.trim(),
      "",
      styleText(section.lines.slice(section.end).join("\n")),
    ]
      .join("\n")
      .trimEnd(),
    block: (b) => (rawText && b.trim() === rawText ? list.trim() : styleText(b)),
  };
}

/** The draft as each style shows it, to recognise a passage quoted while another style was on. */
export const everyStyle = (markdown: string, stored: Reference[] | undefined, papers: Paper[]) => {
  const references = resolveReferences(markdown, stored, papers);
  return CITATION_STYLES.map((s) => plainCitations(styleDraft(markdown, references, papers, s).markdown));
};
