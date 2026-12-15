import type { Paper } from "@/lib/schemas";
import { SourceRateLimited } from "./errors";

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const STOP = new Set(
  "a an the of in on for to and or with by from at as is are was were be how what which why does do can into via using about between".split(
    " ",
  ),
);

export async function searchArxiv(query: string, limit: number, fromDate?: string): Promise<Paper[]> {
  const terms = query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .slice(0, 6);
  if (!terms.length) return [];
  const q = terms.map((t) => `all:${encodeURIComponent(t)}`).join("+AND+");
  const url = `https://export.arxiv.org/api/query?search_query=${q}&max_results=${limit * 2}&sortBy=relevance`;
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 429 || res.status === 503) throw new SourceRateLimited(20);
  if (!res.ok) throw new Error(`arXiv ${res.status}`);
  const xml = await res.text();
  const at = new Date().toISOString();
  const entries = xml.split("<entry>").slice(1);
  let papers: Paper[] = entries.map((e) => {
    const get = (tag: string) =>
      decode(e.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] ?? "");
    const rawId = get("id");
    const published = get("published");
    return {
      id: `arxiv-${rawId.split("/abs/")[1]?.replace(/v\d+$/, "").replace(/[^\w.-]/g, "-") ?? Math.random().toString(36).slice(2)}`,
      source: "arxiv" as const,
      title: get("title"),
      abstract: get("summary"),
      year: published ? Number(published.slice(0, 4)) : null,
      authors: [...e.matchAll(/<name>([\s\S]*?)<\/name>/g)].slice(0, 6).map((m) => decode(m[1])),
      venue: "arXiv",
      url: rawId,
      citations: 0,
      topics: [...e.matchAll(/<category term="([^"]+)"/g)].slice(0, 3).map((m) => m[1]),
      pinned: false,
      addedAt: at,
      fromMonitor: false,
      hasFullText: false,
      fullTextPages: 0,
      _published: published,
    } as Paper & { _published: string };
  });
  if (fromDate) {
    papers = papers.filter((p) => ((p as Paper & { _published: string })._published ?? "") >= fromDate);
  }
  if (papers.length < 3 && terms.length > 2) {
    return searchArxiv(terms.slice(0, 2).join(" "), limit, fromDate);
  }
  return papers.slice(0, limit).map(({ _published, ...p }: Paper & { _published?: string }) => p);
}
