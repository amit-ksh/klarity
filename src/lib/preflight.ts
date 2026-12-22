import type { ProjectBundle } from "./schemas";
import { embeddedIds } from "./embeds";

export type PreflightStatus = "pass" | "warn" | "fail";
export type PreflightCheck = {
  id: string;
  label: string;
  status: PreflightStatus;
  detail: string;
};

const normalizeTitle = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const doiFromUrl = (url: string | null) =>
  url?.match(/doi\.org\/(10\.\d{4,9}\/\S+)/i)?.[1]?.toLowerCase() ?? null;

/** Automated pre-submission checks computed from the current project bundle. */
export function preflightChecks(bundle: ProjectBundle): PreflightCheck[] {
  const { papers, review, manuscript, figures, dataset, screening, integrity } = bundle;
  const checks: PreflightCheck[] = [];

  /* 1 · Retraction / integrity */
  const byPaper = new Map(integrity.map((r) => [r.paperId, r]));
  const flagged = integrity.filter((r) => r.retracted || r.parody);
  const unchecked = papers.filter((p) => !byPaper.has(p.id));
  if (flagged.length) {
    const titles = flagged
      .map((r) => papers.find((p) => p.id === r.paperId)?.title ?? r.paperId)
      .slice(0, 3)
      .join("; ");
    checks.push({
      id: "retraction",
      label: "No retracted or parody references",
      status: "fail",
      detail: `${flagged.length} flagged: ${titles}${flagged.length > 3 ? " …" : ""}`,
    });
  } else if (!papers.length) {
    checks.push({
      id: "retraction",
      label: "No retracted or parody references",
      status: "warn",
      detail: "No papers in the library yet.",
    });
  } else if (unchecked.length) {
    checks.push({
      id: "retraction",
      label: "No retracted or parody references",
      status: "warn",
      detail: `Retraction check not run for ${unchecked.length} of ${papers.length} papers (Integrity tab).`,
    });
  } else {
    checks.push({
      id: "retraction",
      label: "No retracted or parody references",
      status: "pass",
      detail: `All ${papers.length} references checked against OpenAlex.`,
    });
  }

  /* 2 · Reference metadata */
  const missingDoi = papers.filter((p) => !p.url && !p.year).length;
  const missingMeta = papers.filter((p) => !p.year || !p.venue).length;
  if (!papers.length) {
    checks.push({ id: "metadata", label: "Reference metadata complete", status: "warn", detail: "No references yet." });
  } else if (missingDoi || missingMeta) {
    checks.push({
      id: "metadata",
      label: "Reference metadata complete",
      status: "warn",
      detail: `${missingMeta} missing year or venue${missingDoi ? `, ${missingDoi} without a link` : ""}.`,
    });
  } else {
    checks.push({
      id: "metadata",
      label: "Reference metadata complete",
      status: "pass",
      detail: `${papers.length} references have year and venue.`,
    });
  }

  /* 3 · Duplicate references */
  const seenTitles = new Map<string, number>();
  const seenDois = new Map<string, number>();
  for (const p of papers) {
    const t = normalizeTitle(p.title);
    seenTitles.set(t, (seenTitles.get(t) ?? 0) + 1);
    const d = doiFromUrl(p.url);
    if (d) seenDois.set(d, (seenDois.get(d) ?? 0) + 1);
  }
  const duplicateCount =
    [...seenTitles.values()].filter((n) => n > 1).length +
    [...seenDois.values()].filter((n) => n > 1).length;
  checks.push({
    id: "duplicates",
    label: "No duplicate references",
    status: duplicateCount ? "warn" : "pass",
    detail: duplicateCount ? `${duplicateCount} duplicate title/DOI group(s) in the library.` : "Titles and DOIs are unique.",
  });

  /* 4 · Screening */
  const decided = new Map(screening.map((d) => [d.paperId, d.decision]));
  const undecided = papers.filter((p) => !decided.has(p.id) || decided.get(p.id) === "undecided").length;
  if (!papers.length) {
    checks.push({ id: "screening", label: "Screening complete", status: "warn", detail: "No papers to screen." });
  } else if (undecided === papers.length) {
    checks.push({ id: "screening", label: "Screening complete", status: "warn", detail: "Screening not started." });
  } else if (undecided > 0) {
    checks.push({
      id: "screening",
      label: "Screening complete",
      status: "warn",
      detail: `${undecided} of ${papers.length} papers still undecided.`,
    });
  } else {
    checks.push({
      id: "screening",
      label: "Screening complete",
      status: "pass",
      detail: `${papers.length} papers screened.`,
    });
  }

  /* 5 · Citations resolve */
  if (!review) {
    checks.push({ id: "citations", label: "Citations resolve to sources", status: "fail", detail: "No literature review yet." });
  } else {
    const ids = new Set(papers.map((p) => p.id));
    const refs = review.references?.length
      ? review.references
      : papers.map((p, i) => ({ n: i + 1, paperId: p.id }));
    const refByN = new Map(refs.map((r) => [r.n, r.paperId]));
    const cited = new Set<number>();
    for (const m of review.markdown.matchAll(/\[(\d{1,3})\]/g)) cited.add(Number(m[1]));
    const broken = [...cited].filter((n) => {
      const pid = refByN.get(n);
      return !pid || !ids.has(pid);
    });
    const dangling = refs.filter((r) => !ids.has(r.paperId));
    if (broken.length || dangling.length) {
      checks.push({
        id: "citations",
        label: "Citations resolve to sources",
        status: "fail",
        detail: `${broken.length} citation number(s) unresolved${dangling.length ? `, ${dangling.length} reference(s) missing from library` : ""}.`,
      });
    } else if (!cited.size) {
      checks.push({
        id: "citations",
        label: "Citations resolve to sources",
        status: "warn",
        detail: "The review contains no numeric citations.",
      });
    } else {
      checks.push({
        id: "citations",
        label: "Citations resolve to sources",
        status: "pass",
        detail: `${cited.size} citation number(s) map to library papers.`,
      });
    }
  }

  /* 6 · Manuscript sections */
  if (!manuscript) {
    checks.push({ id: "manuscript", label: "Manuscript has core sections", status: "fail", detail: "No manuscript drafted yet." });
  } else {
    const md = manuscript.markdown;
    const hasAbstract = /^#{1,3}\s*abstract/im.test(md);
    const hasRefs = /^#{1,3}\s*(references|bibliography)/im.test(md);
    const hasEnd = /^#{1,3}\s*(conclusion|discussion)/im.test(md);
    const missing = [!hasAbstract && "Abstract", !hasEnd && "Conclusion/Discussion", !hasRefs && "References"].filter(Boolean);
    checks.push({
      id: "manuscript",
      label: "Manuscript has core sections",
      status: missing.length ? "warn" : "pass",
      detail: missing.length ? `Missing: ${missing.join(", ")}.` : "Abstract, Conclusion/Discussion and References present.",
    });
  }

  /* 7 · Figures */
  const draftText = manuscript?.markdown ?? review?.markdown;
  const placed = embeddedIds(draftText);
  const broken = placed.filter((id) => !figures.some((f) => f.id === id)).length;
  const unplaced = figures.filter((f) => !placed.includes(f.id)).length;
  const uncaptioned = figures.filter((f) => !f.caption.trim()).length;
  if (broken) {
    checks.push({
      id: "figures",
      label: "Figures numbered and captioned",
      status: "fail",
      detail: `${broken} figure${broken === 1 ? " in the text was" : "s in the text were"} deleted. Remove or replace the placeholder.`,
    });
  } else if (!figures.length) {
    checks.push({ id: "figures", label: "Figures numbered and captioned", status: "warn", detail: "No figures or tables added." });
  } else if (uncaptioned) {
    checks.push({
      id: "figures",
      label: "Figures numbered and captioned",
      status: "warn",
      detail: `${uncaptioned} of ${figures.length} figures have no caption.`,
    });
  } else if (unplaced) {
    checks.push({
      id: "figures",
      label: "Figures numbered and captioned",
      status: "warn",
      detail: `${unplaced} of ${figures.length} figures are not placed in the text, so exports leave them out.`,
    });
  } else {
    checks.push({
      id: "figures",
      label: "Figures numbered and captioned",
      status: "pass",
      detail: `${figures.length} figure(s) with captions.`,
    });
  }

  /* 8 · Dataset & statistics */
  if (!dataset) {
    checks.push({
      id: "dataset",
      label: "Dataset and statistics",
      status: "warn",
      detail: "No dataset analysed — results are literature-only.",
    });
  } else {
    const tests = (dataset.regressions?.length ?? 0) + (dataset.tests?.length ?? 0);
    checks.push({
      id: "dataset",
      label: "Dataset and statistics",
      status: "pass",
      detail: `${dataset.filename}: ${dataset.rows} rows, ${tests} statistical test(s) computed.`,
    });
  }

  return checks;
}

export function preflightSummary(checks: PreflightCheck[]) {
  return {
    pass: checks.filter((c) => c.status === "pass").length,
    warn: checks.filter((c) => c.status === "warn").length,
    fail: checks.filter((c) => c.status === "fail").length,
  };
}
