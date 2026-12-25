import "server-only";
import { cacheKey, readCache, SEARCH_TTL_MS, writeCache } from "@/lib/cache";
import { searchLiterature, type LiteratureResult } from "./index";

/** The backup source finds less, so its results are only kept until OpenAlex is likely back. */
const BACKUP_TTL_MS = 3_600_000;

/**
 * Search, reusing the same search by anyone from the last day. OpenAlex allows about 1,000
 * searches a day for all of Klarity. Don't use this to look for papers that are new.
 */
export async function searchCached(query: string, limit: number): Promise<LiteratureResult & { reused: boolean }> {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, " ");
  const key = cacheKey("result", normalized, limit);
  // Fixtures are already instant, and a stale copy would hide edits to them.
  const cacheable = process.env.KLARITY_FIXTURES !== "1";
  const hit = cacheable ? await readCache<LiteratureResult>("SEARCH", key) : null;
  if (hit) {
    const addedAt = new Date().toISOString();
    return { ...hit.data, papers: hit.data.papers.map((paper) => ({ ...paper, addedAt })), reused: true };
  }
  const found = await searchLiterature(query, { limit });
  if (cacheable && found.papers.length) {
    await writeCache("SEARCH", key, found, found.source === "OpenAlex" ? SEARCH_TTL_MS : BACKUP_TTL_MS);
  }
  return { ...found, reused: false };
}
