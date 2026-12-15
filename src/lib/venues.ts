import type { Paper } from "./schemas";

export type VenueSuggestion = {
  venue: string;
  papers: number;
  avgCitations: number;
  latestYear: number | null;
  score: number;
};

/**
 * Suggest target venues from the library itself: venues that already publish
 * this literature, weighted by frequency, citation impact and recency.
 */
export function suggestVenues(papers: Paper[], limit = 6): VenueSuggestion[] {
  const map = new Map<
    string,
    { papers: number; citations: number; latestYear: number | null }
  >();
  for (const paper of papers) {
    const venue = (paper.venue ?? "").trim();
    if (!venue || /^arxiv$/i.test(venue)) continue;
    const entry = map.get(venue) ?? { papers: 0, citations: 0, latestYear: null };
    entry.papers += 1;
    entry.citations += paper.citations ?? 0;
    if (paper.year && (entry.latestYear == null || paper.year > entry.latestYear)) {
      entry.latestYear = paper.year;
    }
    map.set(venue, entry);
  }
  const currentYear = new Date().getFullYear();
  const suggestions: VenueSuggestion[] = Array.from(map.entries()).map(([venue, e]) => {
    const avgCitations = e.citations / e.papers;
    const recency = e.latestYear ? Math.max(0, 3 - (currentYear - e.latestYear)) : 0;
    const score = Number(
      (e.papers * 2 + Math.log10(1 + avgCitations) * 1.5 + recency).toFixed(2),
    );
    return { venue, papers: e.papers, avgCitations, latestYear: e.latestYear, score };
  });
  return suggestions.sort((a, b) => b.score - a.score).slice(0, limit);
}
