import "server-only";
import { createHash } from "node:crypto";
import { db } from "./store";

/**
 * Best-effort cache in the main table. Entries are addressed by a hash of their
 * inputs, so a changed input is always a miss. A cache failure never fails the
 * work being cached: reads fall through to a miss and writes are dropped.
 */
type Entry<T> = { data: T; cachedAt: string; expiresAt: string };

const DAY_MS = 86_400_000;
export const INSIGHT_TTL_MS = 90 * DAY_MS;
export const SEARCH_TTL_MS = DAY_MS;

/** Kill switch: KLARITY_CACHE=0 disables reads and writes. */
export const cacheEnabled = () => process.env.KLARITY_CACHE !== "0";

export const cacheKey = (...parts: (string | number)[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");

const pk = (kind: string, key: string) => `CACHE#${kind}#${key}`;

export async function readCache<T>(kind: string, key: string): Promise<Entry<T> | null> {
  if (!cacheEnabled()) return null;
  try {
    const entry = await db.get<Entry<T>>(pk(kind, key), "ENTRY");
    // DynamoDB deletes expired items lazily, so check the time here as well.
    return entry && Date.parse(entry.expiresAt) > Date.now() ? entry : null;
  } catch (e) {
    console.warn(`[cache] ${kind} read failed:`, (e as Error).message);
    return null;
  }
}

export async function writeCache<T>(kind: string, key: string, data: T, ttlMs: number) {
  if (!cacheEnabled()) return;
  const now = Date.now();
  const entry: Entry<T> = {
    data,
    cachedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlMs).toISOString(),
  };
  try {
    await db.put(pk(kind, key), "ENTRY", entry, { expiresAt: now + ttlMs });
  } catch (e) {
    console.warn(`[cache] ${kind} write failed:`, (e as Error).message);
  }
}
