import "server-only";
import type { Paper } from "@/lib/schemas";
import { searchArxiv } from "./arxiv";
import { SourceRateLimited, SourceUnavailable } from "./errors";
import { fixturePapers } from "./fixtures";
import { searchOpenAlex } from "./openalex";
import { searchSemanticScholar } from "./semanticscholar";

export { SourceRateLimited } from "./errors";

type SearchOpts = { limit?: number; fromDate?: string };

export type LiteratureResult = { papers: Paper[]; source: string };

/** Discover papers: OpenAlex first (rich metadata, citations), arXiv as a keyless fallback. Semantic Scholar is off: its license needs permission for commercial use. */
export async function searchLiterature(
  query: string,
  opts: SearchOpts = {},
): Promise<LiteratureResult> {
  if (process.env.KLARITY_FIXTURES === "1") {
    return { papers: fixturePapers.slice(0, opts.limit ?? 12), source: "fixture" };
  }

  const limit = opts.limit ?? 12;
  let rateLimited: SourceRateLimited | null = null;
  let unavailable: SourceUnavailable | null = null;
  try {
    const papers = await searchOpenAlex(query, limit, opts.fromDate);
    if (papers.length) return { papers, source: "OpenAlex" };
  } catch (e) {
    if (e instanceof SourceRateLimited) rateLimited = e;
    else console.warn("[sources] OpenAlex failed:", (e as Error).message);
    if (e instanceof SourceUnavailable) unavailable = e;
  }
  try {
    const papers = await searchArxiv(query, limit, opts.fromDate);
    if (papers.length) return { papers, source: "arXiv" };
  } catch (e) {
    if (e instanceof SourceRateLimited) rateLimited = e;
    else console.warn("[sources] arXiv failed:", (e as Error).message);
  }
  if (process.env.SEMANTIC_SCHOLAR_ENABLED === "1") {
    try {
      const papers = await searchSemanticScholar(query, limit, opts.fromDate);
      if (papers.length) return { papers, source: "Semantic Scholar" };
    } catch (e) {
      if (e instanceof SourceRateLimited) rateLimited = e;
      else console.warn("[sources] Semantic Scholar failed:", (e as Error).message);
    }
  }
  if (rateLimited) throw rateLimited;
  // The main source didn't answer, so "no papers" could be wrong. Failing lets the search be tried again.
  if (unavailable) throw unavailable;
  return { papers: [], source: "none" };
}
