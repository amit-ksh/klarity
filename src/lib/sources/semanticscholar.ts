import type { Paper } from "@/lib/schemas";
import { SourceRateLimited } from "./errors";

type S2Paper = {
  paperId?: string;
  title?: string;
  abstract?: string | null;
  year?: number | null;
  authors?: { name?: string }[];
  venue?: string | null;
  url?: string | null;
  citationCount?: number | null;
  fieldsOfStudy?: string[] | null;
  publicationDate?: string | null;
  externalIds?: { DOI?: string } | null;
};

/** Semantic Scholar Graph API (keyless, rate-limited). */
export async function searchSemanticScholar(
  query: string,
  limit: number,
  fromDate?: string,
): Promise<Paper[]> {
  const params = new URLSearchParams({
    query,
    limit: String(Math.min(limit, 20)),
    fields: "paperId,title,abstract,year,authors,venue,url,citationCount,fieldsOfStudy,publicationDate,externalIds",
  });
  if (fromDate) params.set("year", `${fromDate.slice(0, 4)}-`);
  const res = await fetch(`https://api.semanticscholar.org/graph/v1/paper/search?${params}`, {
    cache: "no-store",
  });
  if (res.status === 429 || res.status === 503) throw new SourceRateLimited(20);
  if (!res.ok) throw new Error(`Semantic Scholar ${res.status}`);
  const json = (await res.json()) as { data?: S2Paper[] };
  const at = new Date().toISOString();
  return (json.data ?? [])
    .filter((p) => p.title)
    .slice(0, limit)
    .map((p) => ({
      id: `s2-${p.paperId ?? Math.random().toString(36).slice(2)}`,
      source: "semanticscholar" as const,
      title: p.title ?? "",
      abstract: p.abstract ?? "",
      year: p.year ?? null,
      authors: (p.authors ?? []).map((a) => a.name ?? "").filter(Boolean).slice(0, 6),
      venue: p.venue || null,
      url: p.url ?? (p.externalIds?.DOI ? `https://doi.org/${p.externalIds.DOI}` : null),
      citations: p.citationCount ?? 0,
      topics: (p.fieldsOfStudy ?? []).slice(0, 3),
      pinned: false,
      addedAt: at,
      fromMonitor: false,
      hasFullText: false,
      fullTextPages: 0,
    }));
}
