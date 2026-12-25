import "server-only";
import { createHash, randomBytes } from "node:crypto";
import * as Y from "yjs";
import { DraftConflict, editDraft, readDraft, readStamp } from "./history";
import { fromBase64, rewriteText, textOf, toBase64 } from "./live-text";
import { draftStamp, type DraftKind, type LivePeer } from "./schemas";
import { db } from "./store";

/**
 * Live editing without a live connection. Each draft has a set of Yjs updates; merging
 * them in any order, any number of times, gives everyone the same text. That is what
 * makes it safe on servers that share nothing but the table:
 *
 *   SEED              the draft's text when live editing first began; written once
 *   U#<id>            an update, either someone's typing or several merged into one
 *   SEQ               counts updates, so a quiet poll costs one tiny read
 *   INFO              what was last saved to the draft: { stamp, seq, at }
 *   STATE#<stamp>     the live state at that save, the common ground for merging in
 *                     changes made elsewhere (a guest, a restore, a regeneration)
 *   WHO#<userId>      when each person last typed, to credit the save
 *   PEER#<clientId>   who is here now, and where
 */
const PK = (projectId: string, doc: DraftKind) => `LIVE#${projectId}#${doc}`;
const SAVE_EVERY_MS = 5_000;
const PEER_MS = 12_000;
const LOCK_MS = 15_000;
const COMPACT_AT = 40;
export const MAX_TEXT = 200_000;
/** A table item holds 400 KB. */
const MAX_STATE = 360_000;

type Info = { stamp: string; seq: number; at: number };
type Who = { name: string; seq: number };
type PeerRow = LivePeer & { userId: string; at: number };

export class LiveError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const load = (updates: string[]) => {
  const doc = new Y.Doc();
  for (const u of updates) Y.applyUpdate(doc, fromBase64(u));
  return doc;
};
const encode = (doc: Y.Doc) => toBase64(Y.encodeStateAsUpdate(doc));
const seqOf = async (pk: string) => (await db.get<{ n: number }>(pk, "SEQ"))?.n ?? 0;

async function addUpdate(pk: string, id: string, update: string) {
  // The row first: whoever sees the new count must also find the update.
  await db.put(pk, `U#${id}`, update);
  return (await db.incr(pk, "SEQ", { n: 1 })).n;
}

async function loadAll(pk: string) {
  const [seed, rows] = await Promise.all([db.get<string>(pk, "SEED"), db.query<string>(pk, "U#")]);
  return { doc: load([...(seed ? [seed] : []), ...rows.map((r) => r.value)]), rows };
}

/** Start from the stored draft. Only one of several people opening it at once gets to do this. */
async function begin(projectId: string, kind: DraftKind): Promise<Info> {
  const pk = PK(projectId, kind);
  const draft = await readDraft(projectId, kind);
  if (!draft) throw new LiveError("There is no draft to edit yet", 404);
  const doc = new Y.Doc();
  textOf(doc).insert(0, draft.markdown);
  const seed = encode(doc);
  if (seed.length > MAX_STATE) throw new LiveError("This draft is too long for live editing", 413);
  const info: Info = { stamp: draftStamp(draft), seq: 0, at: Date.now() };
  // INFO is written once too, with the seed it belongs to.
  await db.create(pk, "BEGIN", { seed, info });
  const winner = (await db.get<{ seed: string; info: Info }>(pk, "BEGIN"))!;
  await db.create(pk, `STATE#${winner.info.stamp}`, winner.seed);
  await db.create(pk, "SEED", winner.seed);
  await db.create(pk, "INFO", winner.info);
  return (await db.get<Info>(pk, "INFO"))!;
}

/**
 * The draft was changed somewhere else since the last save. Work out that change against
 * the state both sides started from, and add it as one more update. Two servers doing
 * this at once produce the very same update, so it can't be applied twice.
 */
async function absorb(projectId: string, kind: DraftKind, info: Info): Promise<Info> {
  const pk = PK(projectId, kind);
  const [draft, state] = await Promise.all([readDraft(projectId, kind), db.get<string>(pk, `STATE#${info.stamp}`)]);
  if (!draft) throw new LiveError("The draft was deleted", 404);
  const stamp = draftStamp(draft);
  if (!state || stamp === info.stamp) return (await db.get<Info>(pk, "INFO")) ?? info;
  const doc = load([state]);
  const before = Y.encodeStateVector(doc);
  const id = createHash("sha256").update(`${info.stamp}>${stamp}`).digest();
  doc.clientID = id.readUInt32BE(0);
  doc.transact(() => rewriteText(textOf(doc), draft.markdown));
  await db.put(pk, `STATE#${stamp}`, encode(doc));
  await addUpdate(pk, `x${id.toString("hex").slice(0, 24)}`, toBase64(Y.encodeStateAsUpdate(doc, before)));
  // seq stays behind on purpose: text typed since the last save still has to be saved.
  const next: Info = { ...info, stamp };
  await db.put(pk, "INFO", next);
  await db.del(pk, `STATE#${info.stamp}`);
  return next;
}

/** Write the live text to the draft and its history. One server at a time; others just try later. */
async function save(projectId: string, kind: DraftKind) {
  const pk = PK(projectId, kind);
  const mine = { id: randomBytes(8).toString("hex"), until: Date.now() + LOCK_MS };
  if (!(await db.create(pk, "LOCK", mine))) {
    const held = await db.get<typeof mine>(pk, "LOCK");
    // A server that stopped halfway leaves its lock behind.
    if (held && held.until < Date.now()) await db.del(pk, "LOCK");
    return;
  }
  try {
    const info = await db.get<Info>(pk, "INFO");
    const seq = await seqOf(pk);
    if (!info || seq <= info.seq) return;
    const { doc, rows } = await loadAll(pk);
    const markdown = textOf(doc).toString();
    // An empty page is more likely an accident than a finished edit; it is kept live, not saved.
    if (!markdown.trim()) return;
    const who = (await db.query<Who>(pk, "WHO#")).filter((r) => r.value.seq > info.seq);
    const author = {
      id: who.length === 1 ? who[0].sk.slice(4) : null,
      name: who.map((r) => r.value.name).join(", ") || "Several people",
    };
    let draft;
    try {
      draft = await editDraft(projectId, kind, markdown, { source: "live", author }, info.stamp);
    } catch (e) {
      if (e instanceof DraftConflict) return; // changed elsewhere just now; the next poll merges it in
      throw e;
    }
    if (!draft) return;
    const stamp = draftStamp(draft);
    const state = encode(doc);
    await db.put(pk, `STATE#${stamp}`, state);
    await db.put(pk, "INFO", { stamp, seq, at: Date.now() } satisfies Info);
    if (stamp !== info.stamp) await db.del(pk, `STATE#${info.stamp}`);
    if (rows.length > COMPACT_AT) {
      // Added next to the updates it replaces, never over them, so a mistimed read or a
      // second compaction can only see something twice, which is harmless.
      await db.put(pk, `U#m${mine.id}`, state);
      await Promise.all(rows.map((r) => db.del(pk, r.sk)));
    }
  } finally {
    const held = await db.get<typeof mine>(pk, "LOCK");
    if (held?.id === mine.id) await db.del(pk, "LOCK");
  }
}

/**
 * Save before someone leaves. Nobody may be left to do it later, so wait for a save that
 * is already running and check that this person's last words made it in.
 */
async function saveNow(projectId: string, kind: DraftKind, seq: number) {
  const pk = PK(projectId, kind);
  for (let attempt = 0; attempt < 20; attempt++) {
    const info = await db.get<Info>(pk, "INFO");
    if (!info || info.seq >= seq) return; // no INFO: the project was just deleted
    const stamp = await readStamp(projectId, kind);
    if (stamp !== null && stamp !== info.stamp) await absorb(projectId, kind, info);
    if (attempt) await new Promise((r) => setTimeout(r, 100 + Math.random() * 200));
    await save(projectId, kind);
  }
}

async function peersOf(pk: string, except?: string): Promise<LivePeer[]> {
  const rows = await db.query<PeerRow>(pk, "PEER#");
  const now = Date.now();
  const gone = rows.filter((r) => now - r.value.at > PEER_MS * 5);
  await Promise.all(gone.map((r) => db.del(pk, r.sk)));
  return rows
    .filter((r) => now - r.value.at < PEER_MS && r.value.clientId !== except)
    .map(({ value: { clientId, name, cursor } }) => ({ clientId, name, cursor }));
}

/** Who is editing, and which version of the draft is current, for people who are reading. */
export async function peek(projectId: string, kind: DraftKind) {
  const [peers, stamp] = await Promise.all([peersOf(PK(projectId, kind)), readStamp(projectId, kind)]);
  return { peers, stamp };
}

export type SyncInput = {
  clientId: string;
  /** what the client typed since its last successful sync */
  update: string | null;
  /** what the client already has */
  vector: string;
  /** the count from its previous sync */
  known: number | null;
  cursor: string | null;
  /** the person is leaving: save now */
  leaving: boolean;
};

export async function sync(projectId: string, kind: DraftKind, user: { id: string; name: string }, input: SyncInput) {
  const pk = PK(projectId, kind);
  let info = (await db.get<Info>(pk, "INFO")) ?? (await begin(projectId, kind));
  const stamp = await readStamp(projectId, kind);
  if (stamp === null) throw new LiveError("The draft was deleted", 404);
  if (stamp !== info.stamp) info = await absorb(projectId, kind, info);

  if (input.update) {
    // Try it out before storing it: a bad update would break the draft for everyone.
    const { doc } = await loadAll(pk);
    try {
      Y.applyUpdate(doc, fromBase64(input.update));
    } catch {
      throw new LiveError("That change could not be read", 400);
    }
    if (textOf(doc).length > MAX_TEXT || encode(doc).length > MAX_STATE) throw new LiveError("The draft is too long", 413);
    const id = createHash("sha256").update(input.update).digest("hex").slice(0, 24); // a retry stores it once
    const seq = await addUpdate(pk, id, input.update);
    await db.put(pk, `WHO#${user.id}`, { name: user.name, seq } satisfies Who);
  }

  const seq = await seqOf(pk);
  let update: string | null = null;
  if (seq !== input.known) {
    const { doc } = await loadAll(pk);
    let missing: Uint8Array;
    try {
      missing = Y.encodeStateAsUpdate(doc, fromBase64(input.vector));
    } catch {
      throw new LiveError("That request could not be read", 400);
    }
    update = toBase64(missing);
  }

  if (input.leaving) await db.del(pk, `PEER#${input.clientId}`);
  else {
    const at = Date.now();
    await db.put(pk, `PEER#${input.clientId}`, { clientId: input.clientId, userId: user.id, name: user.name, cursor: input.cursor, at } satisfies PeerRow);
  }
  if (input.leaving) await saveNow(projectId, kind, seq);
  else if (seq > info.seq && Date.now() - info.at > SAVE_EVERY_MS) await save(projectId, kind);
  const [peers, saved] = await Promise.all([peersOf(pk, input.clientId), db.get<Info>(pk, "INFO")]);
  return { update, seq, peers, saved: (saved?.seq ?? 0) >= seq };
}

export async function deleteLive(projectId: string) {
  for (const kind of ["review", "manuscript"] as const) {
    const rows = await db.query(PK(projectId, kind));
    await Promise.all(rows.map((r) => db.del(PK(projectId, kind), r.sk)));
  }
}
