import "server-only";
import * as repo from "./repo";
import { IntegrityResultSchema, type IntegrityResult, type Paper } from "./schemas";

/** Pull a DOI out of a paper's url when it points at doi.org. */
export function extractDoi(paper: Paper): string | null {
  const url = paper.url ?? "";
  const match = url.match(/doi\.org\/(10\.\d{4,9}\/\S+)/i) ?? url.match(/^doi:(10\.\d{4,9}\/\S+)/i);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]).replace(/[.,;]+$/, "");
  } catch {
    return match[1].replace(/[.,;]+$/, "");
  }
}

const normalizeTitle = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const titleTokens = (title: string) => new Set(normalizeTitle(title).split(" ").filter(Boolean));

/** Token overlap (Jaccard) between two titles, used to accept a title-search match. */
function titleSimilarity(a: string, b: string) {
  const ta = titleTokens(a);
  const tb = titleTokens(b);
  if (!ta.size || !tb.size) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared += 1;
  return shared / (ta.size + tb.size - shared);
}

function localFlags(paper: Paper, all: Paper[]): string[] {
  const flags: string[] = [];
  const doi = extractDoi(paper);
  if (!doi && !paper.url) flags.push("missing-doi");
  if (!paper.year || !paper.venue) flags.push("missing-metadata");
  if (paper.source === "arxiv" || (paper.url ?? "").includes("arxiv.org")) flags.push("preprint");
  const norm = normalizeTitle(paper.title);
  const dup = all.some((other) => {
    if (other.id === paper.id) return false;
    if (normalizeTitle(other.title) === norm) return true;
    const otherDoi = extractDoi(other);
    return Boolean(doi && otherDoi && otherDoi.toLowerCase() === doi.toLowerCase());
  });
  if (dup) flags.push("duplicate");
  return flags;
}

type LookupOutcome = Pick<
  IntegrityResult,
  "status" | "retracted" | "parody" | "source" | "matchedTitle" | "matchedDoi"
>;

type OpenAlexWork = {
  title?: string | null;
  doi?: string | null;
  is_retracted?: boolean;
  is_parody?: boolean;
};

async function openAlexLookup(paper: Paper): Promise<LookupOutcome> {
  const doi = extractDoi(paper);
  const select = "id,doi,title,is_retracted,is_parody";
  const key = process.env.OPENALEX_API_KEY;
  const withKey = (raw: string) => (key ? `${raw}${raw.includes("?") ? "&" : "?"}api_key=${encodeURIComponent(key)}` : raw);
  const url = doi
    ? withKey(`https://api.openalex.org/works/https://doi.org/${doi}?select=${select}`)
    : withKey(`https://api.openalex.org/works?search=${encodeURIComponent(paper.title)}&per-page=1&select=${select}`);

  let work: OpenAlexWork | null = null;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Klarity/0.1 (research integrity check)" },
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
    if (res.status === 404) {
      // DOI not found in OpenAlex — fall back to a title search before giving up.
      if (!doi) return { status: "clear", retracted: false, parody: false, source: "openalex", matchedTitle: null, matchedDoi: null };
      const fallback = await fetch(
        withKey(`https://api.openalex.org/works?search=${encodeURIComponent(paper.title)}&per-page=1&select=${select}`),
        { headers: { "User-Agent": "Klarity/0.1 (research integrity check)" }, signal: AbortSignal.timeout(8_000), cache: "no-store" },
      );
      if (!fallback.ok) throw new Error(`OpenAlex ${fallback.status}`);
      const data = (await fallback.json()) as { results?: OpenAlexWork[] };
      work = data.results?.[0] ?? null;
      if (!work || titleSimilarity(paper.title, work.title ?? "") < 0.7) {
        return { status: "clear", retracted: false, parody: false, source: "openalex", matchedTitle: null, matchedDoi: null };
      }
    } else {
      if (!res.ok) throw new Error(`OpenAlex ${res.status}`);
      const data = (await res.json()) as OpenAlexWork | { results?: OpenAlexWork[] };
      if (doi) {
        work = data as OpenAlexWork;
      } else {
        work = (data as { results?: OpenAlexWork[] }).results?.[0] ?? null;
        if (!work || titleSimilarity(paper.title, work.title ?? "") < 0.7) {
          return { status: "clear", retracted: false, parody: false, source: "openalex", matchedTitle: null, matchedDoi: null };
        }
      }
    }
  } catch {
    return { status: "error", retracted: false, parody: false, source: "openalex", matchedTitle: null, matchedDoi: null };
  }

  const retracted = Boolean(work.is_retracted);
  const parody = Boolean(work.is_parody);
  return {
    status: retracted ? "retracted" : parody ? "parody" : "clear",
    retracted,
    parody,
    source: "openalex",
    matchedTitle: work.title ?? null,
    matchedDoi: work.doi ?? doi,
  };
}

/** Offline deterministic lookup for E2E fixtures: titles mentioning retraction/parody are flagged. */
function fixtureLookup(paper: Paper): LookupOutcome {
  const lower = paper.title.toLowerCase();
  const retracted = /\bretract(ed|ion)?\b/.test(lower);
  const parody = /\bparody\b/.test(lower);
  return {
    status: retracted ? "retracted" : parody ? "parody" : "clear",
    retracted,
    parody,
    source: "fixture",
    matchedTitle: paper.title,
    matchedDoi: extractDoi(paper),
  };
}

export async function checkPaperIntegrity(paper: Paper, all: Paper[]): Promise<IntegrityResult> {
  const flags = localFlags(paper, all);
  const outcome =
    process.env.KLARITY_FIXTURES === "1" ? fixtureLookup(paper) : await openAlexLookup(paper);
  if (outcome.status === "error") flags.push("unverified");
  if (outcome.status === "clear" && !outcome.matchedTitle && !flags.includes("unverified")) {
    flags.push("unmatched");
  }
  return IntegrityResultSchema.parse({
    paperId: paper.id,
    ...outcome,
    checkedAt: new Date().toISOString(),
    flags,
  });
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/**
 * Check every paper in the library against OpenAlex (retraction/parody status)
 * and local metadata rules. Results are cached per paper; pass `force` to re-check.
 */
export async function runIntegrityChecks(projectId: string, opts: { force?: boolean } = {}) {
  const [papers, existing] = await Promise.all([repo.listPapers(projectId), repo.listIntegrity(projectId)]);
  const cached = new Map(existing.map((r) => [r.paperId, r]));
  const results = await mapWithConcurrency(papers, 4, async (paper) => {
    const hit = cached.get(paper.id);
    if (hit && !opts.force) return hit;
    const result = await checkPaperIntegrity(paper, papers);
    await repo.saveIntegrity(projectId, result);
    return result;
  });
  const retracted = results.filter((r) => r.retracted || r.parody).length;
  await repo.log(
    projectId,
    "integrity",
    `Integrity check finished for ${papers.length} papers${retracted ? ` — ${retracted} flagged` : ""}`,
    { level: retracted ? "warn" : "success" },
  );
  return results;
}
