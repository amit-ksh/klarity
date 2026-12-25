import "server-only";
import { blobs } from "./blobs";
import { db } from "./store";

/**
 * Uploaded images and extracted PDF text.
 *
 * With KLARITY_BUCKET set they go to S3, otherwise to the main table in pieces that fit
 * its 400 KB item limit. Reads try S3 first and fall back to the table, so files
 * uploaded before the bucket existed keep working.
 */
const folder = (projectId: string) => `projects/${encodeURIComponent(projectId)}/`;

/* ── images ── */

const imageKey = (projectId: string, figureId: string) => `${folder(projectId)}figures/${encodeURIComponent(figureId)}`;
const IMAGE_PK = (projectId: string, figureId: string) => `FIG#${projectId}#${figureId}`;
const CHUNK_CHARS = 200_000;

export type StoredImage = { mime: string; buffer: Buffer };

export async function saveImage(projectId: string, figureId: string, mime: string, data: Uint8Array) {
  const store = blobs();
  if (store) return store.put(imageKey(projectId, figureId), data, mime);
  const pk = IMAGE_PK(projectId, figureId);
  const base64 = Buffer.from(data).toString("base64");
  const chunks = base64.match(new RegExp(`.{1,${CHUNK_CHARS}}`, "g")) ?? [];
  await Promise.all(chunks.map((c, i) => db.put(pk, `CHUNK#${String(i).padStart(4, "0")}`, { data: c })));
  await db.put(pk, "META", { mime, size: base64.length, chunks: chunks.length });
}

export async function readImage(projectId: string, figureId: string): Promise<StoredImage | null> {
  const stored = await blobs()?.get(imageKey(projectId, figureId));
  if (stored) return { mime: stored.contentType, buffer: Buffer.from(stored.body) };
  const pk = IMAGE_PK(projectId, figureId);
  const meta = await db.get<{ mime: string; chunks: number }>(pk, "META");
  if (!meta) return null;
  const rows = await db.query<{ data: string }>(pk, "CHUNK#");
  if (rows.length !== meta.chunks) return null;
  return { mime: meta.mime, buffer: Buffer.from(rows.map((r) => r.value.data).join(""), "base64") };
}

export async function deleteImage(projectId: string, figureId: string) {
  await blobs()?.delete(imageKey(projectId, figureId));
  const pk = IMAGE_PK(projectId, figureId);
  const rows = await db.query(pk);
  await Promise.all(rows.map((r) => db.del(pk, r.sk)));
}

/* ── PDF text ── */

const textKey = (projectId: string, paperId: string) => `${folder(projectId)}text/${encodeURIComponent(paperId)}.json`;
/** A partition of its own: rows in the project's partition are loaded on every refresh. */
const TEXT_PK = (projectId: string, paperId: string) => `TEXT#${projectId}#${paperId}`;
const PAGE = "PAGE#";

export async function saveText(projectId: string, paperId: string, pages: string[]) {
  const store = blobs();
  if (store) {
    await store.put(textKey(projectId, paperId), JSON.stringify(pages), "application/json");
    return;
  }
  const pk = TEXT_PK(projectId, paperId);
  // The page count is written last. Until then, readers see no text instead of part of it.
  await deleteTextRows(projectId, paperId);
  await Promise.all(pages.map((page, i) => db.put(pk, `${PAGE}${String(i + 1).padStart(4, "0")}`, page)));
  await db.put(pk, "META", { pages: pages.length });
}

export async function readText(projectId: string, paperId: string): Promise<string[] | null> {
  const stored = await blobs()?.get(textKey(projectId, paperId));
  if (stored) return JSON.parse(new TextDecoder().decode(stored.body)) as string[];
  const pk = TEXT_PK(projectId, paperId);
  const meta = await db.get<{ pages: number }>(pk, "META");
  if (!meta) return null;
  const rows = await db.query<string>(pk, PAGE);
  return rows.length === meta.pages ? rows.map((r) => r.value) : null;
}

async function deleteTextRows(projectId: string, paperId: string) {
  const pk = TEXT_PK(projectId, paperId);
  await db.del(pk, "META");
  const rows = await db.query(pk);
  await Promise.all(rows.map((r) => db.del(pk, r.sk)));
}

export async function deleteProjectFiles(projectId: string, paperIds: string[], figureIds: string[]) {
  await blobs()?.deletePrefix(folder(projectId));
  // Files from before the bucket was set up are still in the table.
  await Promise.all(paperIds.map((id) => deleteTextRows(projectId, id)));
  await Promise.all(
    figureIds.map(async (id) => {
      const rows = await db.query(IMAGE_PK(projectId, id));
      await Promise.all(rows.map((r) => db.del(IMAGE_PK(projectId, id), r.sk)));
    }),
  );
}
