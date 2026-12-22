import "server-only";
import { randomBytes } from "node:crypto";
import type { Paper } from "./schemas";

/** One way to talk to Zotero and Mendeley. Hosts are fixed, so no user input reaches a URL's host. */
export type ExternalItem = {
  key: string;
  title: string;
  abstract: string;
  year: number | null;
  authors: string[];
  venue: string | null;
  doi: string | null;
  url: string | null;
};
export type Collection = { id: string; name: string };
export interface ReferenceManager {
  collections(): Promise<Collection[]>;
  items(collectionId: string): Promise<ExternalItem[]>;
  /** Add papers, reporting each one as it is accepted so that a later failure can't lose track of it. */
  add(collectionId: string, papers: Paper[], onAdded: (paperId: string, key: string) => Promise<void>): Promise<void>;
}

/** A failure with a message meant for the person who is syncing. */
export class ReferenceError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}

const MAX_ITEMS = 5_000;
export const cleanDoi = (value: string | null | undefined) => {
  const m = (value ?? "").match(/10\.\d{4,9}\/\S+/);
  return m ? decodeURIComponentSafe(m[0]).replace(/[.,;]+$/, "").toLowerCase() : null;
};
function decodeURIComponentSafe(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
const yearIn = (s: string | number | null | undefined) => Number(String(s ?? "").match(/\b(1[5-9]|20)\d{2}\b/)?.[0]) || null;
const splitName = (name: string) => {
  const parts = name.trim().split(/\s+/);
  return { first: parts.slice(0, -1).join(" "), last: parts.at(-1) ?? "" };
};
const webUrl = (url: string | null | undefined) => (url && /^https?:\/\//i.test(url) ? url : null);

async function request(name: string, url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000), redirect: "error" });
  } catch {
    throw new ReferenceError(`${name} did not respond. Try again in a few minutes.`);
  }
  if (res.ok) return res;
  if (res.status === 401 || res.status === 403) {
    throw new ReferenceError(`${name} refused access. Reconnect it in Settings.`, 409);
  }
  if (res.status === 404) throw new ReferenceError(`That ${name} collection no longer exists. Choose another.`, 409);
  if (res.status === 429 || res.status === 503) throw new ReferenceError(`${name} is busy. Try again in a few minutes.`, 503);
  throw new ReferenceError(`${name} returned an error (${res.status}). Try again later.`);
}

/** Address of the next page, if it is on the same service. */
function nextPage(res: Response, base: string) {
  const next = res.headers.get("link")?.match(/<([^>]+)>;\s*rel="?next"?/)?.[1];
  return next && new URL(next).origin === new URL(base).origin ? next : null;
}

/* ── Zotero ── */

const zoteroApi = () => process.env.ZOTERO_API_URL ?? "https://api.zotero.org";
export type ZoteroCredential = { key: string; userId: number };
type ZoteroData = {
  itemType: string;
  title?: string;
  abstractNote?: string;
  date?: string;
  publicationTitle?: string;
  proceedingsTitle?: string;
  bookTitle?: string;
  repository?: string;
  publisher?: string;
  university?: string;
  DOI?: string;
  url?: string;
  extra?: string;
  creators?: { creatorType: string; firstName?: string; lastName?: string; name?: string }[];
};
const zoteroHeaders = (key: string) => ({ "Zotero-API-Key": key, "Zotero-API-Version": "3" });

/** Check a key before keeping it. */
export async function checkZoteroKey(key: string): Promise<ZoteroCredential & { username: string }> {
  const res = await request("Zotero", `${zoteroApi()}/keys/current`, { headers: zoteroHeaders(key) }).catch((e) => {
    throw e instanceof ReferenceError && e.status === 409 ? new ReferenceError("Zotero doesn't recognise that key.", 400) : e;
  });
  const info = (await res.json()) as { userID?: number; username?: string; access?: { user?: { library?: boolean; write?: boolean } } };
  if (!info.userID) throw new ReferenceError("Zotero doesn't recognise that key.", 400);
  if (!info.access?.user?.library || !info.access.user.write) {
    throw new ReferenceError("That key can't read and write your library. Create one with library access and write access.", 400);
  }
  return { key, userId: info.userID, username: info.username ?? "Zotero" };
}

const NOT_A_REFERENCE = new Set(["attachment", "note", "annotation"]);

export function zotero({ key, userId }: ZoteroCredential): ReferenceManager {
  const base = `${zoteroApi()}/users/${userId}`;
  async function all<T>(path: string): Promise<T[]> {
    const out: T[] = [];
    let url: string | null = `${base}${path}${path.includes("?") ? "&" : "?"}limit=100`;
    while (url) {
      const res: Response = await request("Zotero", url, { headers: zoteroHeaders(key) });
      out.push(...((await res.json()) as T[]));
      url = out.length < MAX_ITEMS ? nextPage(res, base) : null;
    }
    return out;
  }
  return {
    async collections() {
      const rows = await all<{ key: string; data: { name: string } }>("/collections");
      return rows.map((c) => ({ id: c.key, name: c.data.name })).sort((a, b) => a.name.localeCompare(b.name));
    },
    async items(collectionId) {
      const rows = await all<{ key: string; data: ZoteroData }>(`/collections/${encodeURIComponent(collectionId)}/items/top`);
      return rows
        .filter(({ data }) => !NOT_A_REFERENCE.has(data.itemType) && data.title?.trim())
        .map(({ key: item, data }) => ({
          key: item,
          title: data.title!.trim(),
          abstract: data.abstractNote ?? "",
          year: yearIn(data.date),
          authors: (data.creators ?? [])
            .filter((c) => c.creatorType === "author")
            .map((c) => c.name ?? [c.firstName, c.lastName].filter(Boolean).join(" "))
            .filter(Boolean),
          venue:
            data.publicationTitle || data.proceedingsTitle || data.bookTitle || data.repository || data.publisher || data.university || null,
          doi: cleanDoi(data.DOI) ?? cleanDoi(data.extra?.match(/^DOI:\s*(\S+)/im)?.[1]) ?? cleanDoi(data.url),
          url: webUrl(data.url),
        }));
    },
    async add(collectionId, papers, onAdded) {
      for (let i = 0; i < papers.length; i += 50) {
        const batch = papers.slice(i, i + 50);
        const res = await request("Zotero", `${base}/items`, {
          method: "POST",
          // The token makes Zotero refuse the same batch twice.
          headers: { ...zoteroHeaders(key), "Content-Type": "application/json", "Zotero-Write-Token": randomBytes(16).toString("hex") },
          body: JSON.stringify(
            batch.map((p) => ({
              itemType: "journalArticle",
              title: p.title,
              creators: p.authors.map((name) => {
                const { first, last } = splitName(name);
                return first ? { creatorType: "author", firstName: first, lastName: last } : { creatorType: "author", name };
              }),
              abstractNote: p.abstract,
              publicationTitle: p.venue ?? "",
              date: p.year ? String(p.year) : "",
              DOI: cleanDoi(p.url) ?? "",
              url: p.url ?? "",
              tags: [],
              collections: [collectionId],
              relations: {},
            })),
          ),
        });
        const { success = {} } = (await res.json()) as { success?: Record<string, string> };
        for (const [index, item] of Object.entries(success)) await onAdded(batch[Number(index)].id, item);
      }
    },
  };
}

/* ── Mendeley ── */

const mendeleyApi = () => process.env.MENDELEY_API_URL ?? "https://api.mendeley.com";
export type MendeleyCredential = { access: string; refresh: string; expiresAt: number };
export const mendeleyConfigured = () => Boolean(process.env.MENDELEY_CLIENT_ID && process.env.MENDELEY_CLIENT_SECRET);

export const mendeleyAuthorizeUrl = (redirectUri: string, state: string) =>
  `${mendeleyApi()}/oauth/authorize?${new URLSearchParams({
    client_id: process.env.MENDELEY_CLIENT_ID ?? "",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "all",
    state,
  })}`;

export async function mendeleyToken(grant: Record<string, string>): Promise<MendeleyCredential> {
  const res = await request("Mendeley", `${mendeleyApi()}/oauth/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${process.env.MENDELEY_CLIENT_ID}:${process.env.MENDELEY_CLIENT_SECRET}`).toString("base64")}`,
    },
    body: new URLSearchParams(grant),
  }).catch((e) => {
    // An expired sign-in comes back as a plain 400.
    throw e instanceof ReferenceError && /\(400\)/.test(e.message)
      ? new ReferenceError("Your Mendeley sign-in has expired. Reconnect it in Settings.", 409)
      : e;
  });
  const t = (await res.json()) as { access_token: string; refresh_token?: string; expires_in?: number };
  return {
    access: t.access_token,
    refresh: t.refresh_token ?? grant.refresh_token ?? "",
    expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000,
  };
}

type MendeleyDocument = {
  id: string;
  title: string;
  abstract?: string;
  year?: number;
  source?: string;
  authors?: { first_name?: string; last_name?: string }[];
  identifiers?: { doi?: string };
  websites?: string[];
};
const DOCUMENT = "application/vnd.mendeley-document.1+json";

export function mendeley(accessToken: string): ReferenceManager {
  const auth = { Authorization: `Bearer ${accessToken}` };
  async function all<T>(path: string, accept: string): Promise<T[]> {
    const out: T[] = [];
    let url: string | null = `${mendeleyApi()}${path}`;
    while (url) {
      const res: Response = await request("Mendeley", url, { headers: { ...auth, Accept: accept } });
      out.push(...((await res.json()) as T[]));
      url = out.length < MAX_ITEMS ? nextPage(res, mendeleyApi()) : null;
    }
    return out;
  }
  return {
    async collections() {
      const rows = await all<{ id: string; name: string }>("/folders?limit=500", "application/vnd.mendeley-folder.1+json");
      return rows.map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
    },
    async items(collectionId) {
      // A folder lists only ids; the details come from the library.
      const [inFolder, library] = await Promise.all([
        all<{ id: string }>(`/folders/${encodeURIComponent(collectionId)}/documents?limit=500`, DOCUMENT),
        all<MendeleyDocument>("/documents?view=all&limit=500", DOCUMENT),
      ]);
      const ids = new Set(inFolder.map((d) => d.id));
      return library
        .filter((d) => ids.has(d.id) && d.title?.trim())
        .map((d) => ({
          key: d.id,
          title: d.title.trim(),
          abstract: d.abstract ?? "",
          year: d.year ?? null,
          authors: (d.authors ?? []).map((a) => [a.first_name, a.last_name].filter(Boolean).join(" ")).filter(Boolean),
          venue: d.source ?? null,
          doi: cleanDoi(d.identifiers?.doi),
          url: webUrl(d.websites?.[0]),
        }));
    },
    async add(collectionId, papers, onAdded) {
      for (const p of papers) {
        const doi = cleanDoi(p.url);
        const res = await request("Mendeley", `${mendeleyApi()}/documents`, {
          method: "POST",
          headers: { ...auth, "Content-Type": DOCUMENT, Accept: DOCUMENT },
          body: JSON.stringify({
            type: "journal",
            title: p.title.slice(0, 255),
            authors: p.authors.map((name) => {
              const { first, last } = splitName(name);
              return first ? { first_name: first, last_name: last } : { last_name: last };
            }),
            ...(p.abstract ? { abstract: p.abstract } : {}),
            ...(p.year ? { year: p.year } : {}),
            ...(p.venue ? { source: p.venue.slice(0, 255) } : {}),
            ...(doi ? { identifiers: { doi } } : {}),
            ...(p.url ? { websites: [p.url] } : {}),
          }),
        });
        const { id } = (await res.json()) as { id: string };
        const file = () =>
          request("Mendeley", `${mendeleyApi()}/folders/${encodeURIComponent(collectionId)}/documents`, {
            method: "POST",
            headers: { ...auth, "Content-Type": DOCUMENT },
            body: JSON.stringify({ id }),
          });
        // The document exists by now; leaving it outside the folder would add it again next time.
        await file().catch(file);
        await onAdded(p.id, id);
      }
    },
  };
}
