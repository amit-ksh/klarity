import "server-only";
import { db } from "./store";
import { draftStamp, type DraftKind, type DraftVersion, type Manuscript, type Review } from "./schemas";

/**
 * Version history for the review and the manuscript.
 *
 * Versions live in their own partition because the workspace polls the whole project
 * partition, and full copies of the text would make every poll heavier. The list
 * (META) is stored apart from the text (BODY) for the same reason.
 */
const PK = (projectId: string) => `HISTORY#${projectId}`;
const DRAFT_SK: Record<DraftKind, string> = { review: "REVIEW", manuscript: "MANUSCRIPT" };
const metaSk = (v: Pick<DraftVersion, "doc" | "createdAt" | "id">) => `META#${v.doc}#${v.createdAt}#${v.id}`;
const bodySk = (id: string) => `BODY#${id}`;

/** One person's saves within this window become one version, so autosave stays readable. */
const MERGE_MS = 5 * 60_000;

type Drafts = { review: Review; manuscript: Manuscript };
export type Author = { id: string | null; name: string };
type Change = { source: DraftVersion["source"]; author: Author; restoredFrom?: string };

export class DraftConflict extends Error {
  constructor(public current: Review | Manuscript) {
    super("The draft changed since you opened it");
  }
}

/** Newest first, without the text. */
export async function listVersions(projectId: string, doc?: DraftKind): Promise<DraftVersion[]> {
  const rows = await db.query<DraftVersion>(PK(projectId), doc ? `META#${doc}#` : "META#");
  return rows.map((r) => r.value).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getVersion(projectId: string, id: string) {
  const [versions, body] = await Promise.all([
    listVersions(projectId),
    db.get<{ markdown: string }>(PK(projectId), bodySk(id)),
  ]);
  const version = versions.find((v) => v.id === id);
  return version && body ? { version, markdown: body.markdown } : null;
}

export async function nameVersion(projectId: string, id: string, label: string | null) {
  const version = (await listVersions(projectId)).find((v) => v.id === id);
  if (!version) return null;
  const next = { ...version, label };
  await db.put(PK(projectId), metaSk(version), next);
  return next;
}

export async function deleteHistory(projectId: string) {
  const rows = await db.query(PK(projectId));
  await Promise.all(rows.map((r) => db.del(PK(projectId), r.sk)));
}

async function write(projectId: string, version: DraftVersion, markdown: string) {
  // Text first: a listed version must always have its text.
  await db.put(PK(projectId), bodySk(version.id), { markdown });
  await db.put(PK(projectId), metaSk(version), version);
}

const newId = () => `v_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

async function record(
  projectId: string,
  doc: DraftKind,
  markdown: string,
  previous: Review | Manuscript | null,
  { source, author, restoredFrom }: Change,
  at: string,
) {
  const [latest] = await listVersions(projectId, doc);
  // Text written before history existed would be lost by the first tracked save.
  if (!latest && previous) {
    const stamp = draftStamp(previous);
    await write(
      projectId,
      {
        id: newId(),
        doc,
        source: "earlier",
        authorId: null,
        authorName: "Before version history",
        label: null,
        restoredFrom: null,
        createdAt: stamp,
        updatedAt: stamp,
      },
      previous.markdown,
    );
  }
  const typing = source === "edit" || source === "share";
  const recent = latest && latest.source === source && !latest.label && Date.parse(at) - Date.parse(latest.createdAt) < MERGE_MS;
  // People editing together share one version that names them all.
  const together = source === "live" && recent;
  const merge = together || (recent && typing && latest.authorId === author.id && latest.authorName === author.name);
  const names = together ? [...new Set([...latest.authorName.split(", "), ...author.name.split(", ")])].join(", ") : author.name;
  await write(
    projectId,
    merge
      ? { ...latest, authorId: latest.authorId === author.id ? author.id : null, authorName: names, updatedAt: at }
      : {
          id: newId(),
          doc,
          source,
          authorId: author.id,
          authorName: author.name,
          label: null,
          restoredFrom: restoredFrom ?? null,
          createdAt: at,
          updatedAt: at,
        },
    markdown,
  );
}

export const readDraft = <K extends DraftKind>(projectId: string, doc: K) =>
  db.get<Drafts[K]>(`P#${projectId}`, DRAFT_SK[doc]);

/** The draft's stamp in a row of its own, so live editing can watch for changes without loading the text. */
const STAMP_SK = (doc: DraftKind) => `STAMP#${doc}`;
async function writeDraft<K extends DraftKind>(projectId: string, doc: K, draft: Drafts[K]) {
  await db.put(`P#${projectId}`, DRAFT_SK[doc], draft);
  await db.put(PK(projectId), STAMP_SK(doc), { stamp: draftStamp(draft) });
}
export async function readStamp(projectId: string, doc: DraftKind): Promise<string | null> {
  const row = await db.get<{ stamp: string }>(PK(projectId), STAMP_SK(doc));
  if (row) return row.stamp;
  const draft = await readDraft(projectId, doc); // written before stamps had a row
  return draft && draftStamp(draft);
}

/**
 * Change a draft's text and record who did it. With `baseVersion`, a draft that has
 * moved on since then throws DraftConflict and nothing is written. The version is
 * written before the draft, so even two saves at the same instant are both kept.
 */
export async function editDraft<K extends DraftKind>(
  projectId: string,
  doc: K,
  markdown: string,
  change: Change,
  baseVersion?: string,
): Promise<Drafts[K] | null> {
  const current = await readDraft(projectId, doc);
  if (!current) return null;
  if (baseVersion && draftStamp(current) !== baseVersion) throw new DraftConflict(current);
  if (current.markdown === markdown) return current;
  // The stamp identifies the text, so two changes must never share one.
  const at = new Date(Math.max(Date.now(), (Date.parse(draftStamp(current)) || 0) + 1)).toISOString();
  await record(projectId, doc, markdown, current, change, at);
  const next = { ...current, markdown, editedAt: at, editedBy: change.author.name };
  await writeDraft(projectId, doc, next);
  return next;
}

/** Store a newly generated draft, keeping the one it replaces in the history. */
export async function saveGenerated<K extends DraftKind>(projectId: string, doc: K, draft: Drafts[K]) {
  const previous = await readDraft(projectId, doc);
  await record(
    projectId,
    doc,
    draft.markdown,
    previous,
    { source: "ai", author: { id: null, name: "Klarity" } },
    draftStamp(draft),
  );
  await writeDraft(projectId, doc, draft);
}
