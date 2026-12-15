import type { Paper } from "@/lib/schemas";
import { SourceRateLimited } from "./errors";

type OAWork = {
  id: string;
  title: string | null;
  publication_year: number | null;
  cited_by_count: number;
  doi: string | null;
  authorships?: { author: { display_name: string } }[];
  primary_location?: { source?: { display_name?: string } | null; landing_page_url?: string | null } | null;
  abstract_inverted_index?: Record<string, number[]> | null;
  topics?: { display_name: string }[];
};

function invertAbstract(idx: Record<string, number[]> | null | undefined) {
  if (!idx) return "";
  const words: string[] = [];
  for (const [w, positions] of Object.entries(idx)) for (const p of positions) words[p] = w;
  return words.filter(Boolean).join(" ");
}

export async function searchOpenAlex(query: string, limit: number, fromDate?: string): Promise<Paper[]> {
  const url = new URL("https://api.openalex.org/works");
  url.searchParams.set("search", query);
  url.searchParams.set("per-page", String(limit));
  url.searchParams.set(
    "filter",
    ["has_abstract:true", "type:article|preprint|review", fromDate ? `from_publication_date:${fromDate}` : null]
      .filter(Boolean)
      .join(","),
  );
  url.searchParams.set(
    "select",
    "id,title,publication_year,cited_by_count,doi,authorships,primary_location,abstract_inverted_index,topics",
  );
  if (process.env.OPENALEX_API_KEY) url.searchParams.set("api_key", process.env.OPENALEX_API_KEY);

  const res = await fetch(url, { headers: { "User-Agent": "Klarity/0.1" }, cache: "no-store" });
  if (res.status === 429) {
    const body = (await res.json().catch(() => ({}))) as { retryAfter?: number };
    throw new SourceRateLimited(body.retryAfter ?? 30);
  }
  if (!res.ok) throw new Error(`OpenAlex ${res.status}`);
  const json = (await res.json()) as { results: OAWork[] };
  const at = new Date().toISOString();
  return json.results
    .map((w) => ({
      id: w.id.replace("https://openalex.org/", ""),
      source: "openalex" as const,
      title: (w.title ?? "Untitled").replace(/<[^>]+>/g, ""),
      abstract: invertAbstract(w.abstract_inverted_index),
      year: w.publication_year,
      authors: (w.authorships ?? []).slice(0, 6).map((a) => a.author.display_name),
      venue: w.primary_location?.source?.display_name ?? null,
      url: w.doi ?? w.primary_location?.landing_page_url ?? w.id,
      citations: w.cited_by_count ?? 0,
      topics: (w.topics ?? []).slice(0, 3).map((t) => t.display_name),
      pinned: false,
      addedAt: at,
      fromMonitor: false,
      hasFullText: false,
      fullTextPages: 0,
    }))
    .filter((p) => p.abstract.length > 120);
}
