import "server-only";
import { titleKey } from "./pipeline";
import {
  cleanDoi,
  mendeley,
  mendeleyToken,
  ReferenceError,
  zotero,
  type ExternalItem,
  type MendeleyCredential,
  type ReferenceManager,
  type ZoteroCredential,
} from "./reference-managers";
import { spendAiUpTo } from "./ai-allowance";
import { paperRoom } from "./limits";
import * as repo from "./repo";
import { ingestPapers } from "./runtime";
import { PaperSchema, type Paper, type Project, type ReferenceLink, type ReferenceProvider } from "./schemas";
import { decrypt, encrypt } from "./secrets";
import { db } from "./store";

/* ── connections: one per person and service, encrypted ── */

type Connection = { account: string; sealed: string; connectedAt: string };
const CONN = (provider: ReferenceProvider) => `REFERENCES#${provider}`;
const context = (userId: string, provider: ReferenceProvider) => `${userId}:${provider}`;

export async function saveConnection(
  userId: string,
  provider: ReferenceProvider,
  account: string,
  credential: ZoteroCredential | MendeleyCredential,
) {
  const row: Connection = { account, sealed: encrypt(credential, context(userId, provider)), connectedAt: new Date().toISOString() };
  await db.put(`USER#${userId}`, CONN(provider), row);
}
/** What the browser may know: never the credential. */
export async function getConnection(userId: string, provider: ReferenceProvider) {
  const row = await db.get<Connection>(`USER#${userId}`, CONN(provider));
  return row && { account: row.account, connectedAt: row.connectedAt };
}
export const deleteConnection = (userId: string, provider: ReferenceProvider) => db.del(`USER#${userId}`, CONN(provider));

export async function openManager(userId: string, provider: ReferenceProvider): Promise<ReferenceManager> {
  const row = await db.get<Connection>(`USER#${userId}`, CONN(provider));
  const name = provider === "zotero" ? "Zotero" : "Mendeley";
  if (!row) throw new ReferenceError(`Connect ${name} in Settings first.`, 409);
  let credential: ZoteroCredential | MendeleyCredential;
  try {
    credential = decrypt(row.sealed, context(userId, provider));
  } catch {
    throw new ReferenceError(`Reconnect ${name} in Settings.`, 409);
  }
  if (provider === "zotero") return zotero(credential as ZoteroCredential);
  let token = credential as MendeleyCredential;
  if (token.expiresAt < Date.now() + 60_000) {
    token = await mendeleyToken({ grant_type: "refresh_token", refresh_token: token.refresh });
    await saveConnection(userId, provider, row.account, token);
  }
  return mendeley(token.access);
}

/* ── the project's link and what was already exchanged ── */

const P = (id: string) => `P#${id}`;
/** Its own partition: a large collection's rows shouldn't load with every project refresh. */
const PAIRS = (id: string) => `REFPAIRS#${id}`;
const PAIR = (link: Pick<ReferenceLink, "provider" | "collectionId">) => `${link.provider}#${link.collectionId}#`;
export const getLink = (projectId: string) => db.get<ReferenceLink>(P(projectId), "REFLINK");
export const saveLink = (projectId: string, link: ReferenceLink) => db.put(P(projectId), "REFLINK", link);
export const deleteLink = (projectId: string) => db.del(P(projectId), "REFLINK");

/** Each new paper is analysed, which costs time and money, so take a large library in parts. */
const MAX_IMPORT = 50;
const LOCK_MS = 3 * 60_000;

export type SyncResult = {
  imported: number;
  exported: number;
  /** papers the other side did not accept */
  failed: number;
  /** items left for the next sync */
  remaining: number;
  /** items that don't fit in the plan's library */
  overLimit: number;
};

const toPaper = (item: ExternalItem): Paper =>
  PaperSchema.parse({
    id: repo.uid("imp_"),
    source: "imported",
    title: item.title,
    abstract: item.abstract,
    year: item.year,
    authors: item.authors,
    venue: item.venue,
    url: item.doi ? `https://doi.org/${item.doi}` : item.url,
    addedAt: new Date().toISOString(),
  });

/**
 * Exchange what one side has and the other lacks. Nothing is ever deleted or changed on
 * either side. A pair, once seen, is remembered: an item someone removes from the
 * collection is not sent back, and edited titles don't create duplicates.
 */
export async function syncReferences(project: Project, link: ReferenceLink): Promise<SyncResult> {
  const lock = await db.get<{ at: string }>(P(project.id), "REFLOCK");
  if (lock && Date.now() - Date.parse(lock.at) < LOCK_MS) throw new ReferenceError("A sync is already running.", 409);
  await db.put(P(project.id), "REFLOCK", { at: new Date().toISOString() });
  try {
    const manager = await openManager(link.userId, link.provider);
    const [items, papers, pairs] = await Promise.all([
      manager.items(link.collectionId),
      repo.listPapers(project.id),
      db.query<{ paperId: string }>(PAIRS(project.id), PAIR(link)),
    ]);
    const paired = new Map(pairs.map((r) => [r.sk.slice(PAIR(link).length), r.value.paperId]));
    const pair = (key: string, paperId: string) => {
      paired.set(key, paperId);
      return db.put(PAIRS(project.id), `${PAIR(link)}${key}`, { paperId });
    };
    const byDoi = new Map(papers.flatMap((p) => (cleanDoi(p.url) ? [[cleanDoi(p.url)!, p.id] as const] : [])));
    const byTitle = new Map(papers.map((p) => [titleKey(p.title), p.id]));

    const fresh: ExternalItem[] = [];
    for (const item of items) {
      if (paired.has(item.key)) continue;
      const match = (item.doi && byDoi.get(item.doi)) || byTitle.get(titleKey(item.title));
      if (match) await pair(item.key, match);
      else fresh.push(item);
    }

    const room = fresh.length ? await paperRoom(project) : Infinity;
    const wanted = Math.min(fresh.length, MAX_IMPORT, room);
    const affordable = wanted ? await spendAiUpTo(project.ownerId ?? link.userId, "paper", wanted) : 0;
    const batch = fresh.slice(0, affordable).map((item) => ({ item, paper: toPaper(item) }));
    const { added } = batch.length ? await ingestPapers(project.id, batch.map((b) => b.paper)) : { added: [] };
    const accepted = new Set(added.map((p) => p.id));
    for (const { item, paper } of batch) {
      if (accepted.has(paper.id)) await pair(item.key, paper.id);
      else {
        // The collection lists the same work twice; both stand for one paper.
        const twin = batch.find((b) => accepted.has(b.paper.id) && titleKey(b.item.title) === titleKey(item.title));
        if (twin) await pair(item.key, twin.paper.id);
      }
    }

    const known = new Set(paired.values());
    const missing = papers.filter((p) => !known.has(p.id));
    let exported = 0;
    if (missing.length) {
      await manager.add(link.collectionId, missing, async (paperId, key) => {
        await pair(key, paperId);
        exported++;
      });
    }

    const result = {
      imported: added.length,
      exported,
      failed: missing.length - exported,
      remaining: Math.max(0, Math.min(fresh.length, room) - batch.length),
      overLimit: Math.max(0, fresh.length - room),
    };
    await saveLink(project.id, { ...link, lastSyncAt: new Date().toISOString() });
    await repo.log(
      project.id,
      "reference-sync",
      `Synced with ${link.provider === "zotero" ? "Zotero" : "Mendeley"}: ${result.imported} in, ${result.exported} out`,
      { primitive: "api", level: "success" },
    );
    return result;
  } finally {
    await db.del(P(project.id), "REFLOCK");
  }
}
