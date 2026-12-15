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
