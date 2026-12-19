import "server-only";
import { db } from "./store";
import type {
  Annotation,
  BillingCustomer,
  Comment,
  DatasetAnalysis,
  EvidenceGraph,
  Figure,
  Gap,
  IntegrityResult,
  LogEntry,
  Manuscript,
  MemoryDigest,
  MonitorState,
  Note,
  Paper,
  PaperInsight,
  Project,
  ProjectBundle,
  Review,
  ScreeningDecision,
  ShareLink,
  SharePermission,
  Subscription,
} from "./schemas";

const P = (id: string) => `P#${id}`;
const INDEX = "PROJECTS";

export const now = () => new Date().toISOString();
export const uid = (prefix = "") =>
  `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/* ── projects ── */

export async function createProject(p: Project) {
  await db.put(P(p.id), "META", p);
  await db.put(INDEX, `${p.createdAt}#${p.id}`, { id: p.id });
}

export async function getProject(id: string) {
  return db.get<Project>(P(id), "META");
}

export async function updateProject(id: string, patch: Partial<Project>) {
  const cur = await getProject(id);
  if (!cur) return null;
  const next = { ...cur, ...patch, updatedAt: now() };
  await db.put(P(id), "META", next);
  return next;
}

export async function listProjects(ownerId?: string) {
  const idx = await db.query<{ id: string }>(INDEX);
  const projects = await Promise.all(
    idx.reverse().map(async ({ value }) => {
      const [project, papers, progress] = await Promise.all([
        getProject(value.id),
        db.query<Paper>(P(value.id), "PAPER#"),
        getProgress(value.id),
      ]);
      return project ? { ...project, paperCount: papers.length, analyzed: progress.analyzed } : null;
    }),
  );
  return projects
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .filter((p) => (ownerId === undefined ? true : p.ownerId === ownerId));
}

export async function deleteProject(id: string) {
  const all = await db.query(P(id));
  await Promise.all(all.map((r) => db.del(P(id), r.sk)));
  const idx = await db.query<{ id: string }>(INDEX);
  await Promise.all(idx.filter((r) => r.value.id === id).map((r) => db.del(INDEX, r.sk)));
}

/* ── papers & insights ── */

export const savePaper = (projectId: string, paper: Paper) =>
  db.put(P(projectId), `PAPER#${paper.id}`, paper);
export const getPaper = (projectId: string, paperId: string) =>
  db.get<Paper>(P(projectId), `PAPER#${paperId}`);
export const listPapers = async (projectId: string) =>
  (await db.query<Paper>(P(projectId), "PAPER#")).map((r) => r.value);

export const saveInsight = (projectId: string, insight: PaperInsight) =>
  db.put(P(projectId), `INSIGHT#${insight.paperId}`, insight);
export const listInsights = async (projectId: string) =>
  (await db.query<PaperInsight>(P(projectId), "INSIGHT#")).map((r) => r.value);

export async function getProgress(projectId: string) {
  return (
    (await db.get<{ analyzed: number; total: number; batches: number }>(P(projectId), "PROGRESS")) ?? {
      analyzed: 0,
      total: 0,
      batches: 0,
    }
  );
}
export const saveProgress = (
  projectId: string,
  v: { analyzed: number; total: number; batches: number },
) => db.put(P(projectId), "PROGRESS", v);

/** The batch ledger: one atomic progress write per batch instead of per paper. */
export async function tallyAnalyses(projectId: string, batchSize: number) {
  await db.incr(P(projectId), "PROGRESS", { analyzed: batchSize, batches: 1 });
  return getProgress(projectId);
}

/* ── synthesis artifacts ── */

export const saveGraph = (id: string, g: EvidenceGraph) => db.put(P(id), "GRAPH", g);
export const getGraph = (id: string) => db.get<EvidenceGraph>(P(id), "GRAPH");
export const saveGaps = (id: string, gaps: Gap[]) => db.put(P(id), "GAPS", gaps);
export const getGaps = async (id: string) => (await db.get<Gap[]>(P(id), "GAPS")) ?? [];
export const saveReview = (id: string, r: Review) => db.put(P(id), "REVIEW", r);
export const getReview = (id: string) => db.get<Review>(P(id), "REVIEW");
export const saveMemory = (id: string, m: MemoryDigest) => db.put(P(id), "MEMORY", m);
export const getMemory = (id: string) => db.get<MemoryDigest>(P(id), "MEMORY");
export const saveMonitor = (id: string, m: MonitorState) => db.put(P(id), "MONITOR", m);
export const getMonitor = (id: string) => db.get<MonitorState>(P(id), "MONITOR");

/* ── full text ── */

const fullTextPrefix = (paperId: string) => `FULLTEXT#${paperId}#`;

export async function clearFullText(projectId: string, paperId: string) {
  const rows = await db.query(P(projectId), fullTextPrefix(paperId));
  await Promise.all(rows.map((r) => db.del(P(projectId), r.sk)));
}

/** Store one item per PDF page so no page can exceed DynamoDB's item limit. */
export async function saveFullText(projectId: string, paperId: string, pages: string[]) {
  await clearFullText(projectId, paperId);
  for (let i = 0; i < pages.length; i++) {
    await db.put(
      P(projectId),
      `${fullTextPrefix(paperId)}${String(i + 1).padStart(4, "0")}`,
      pages[i],
    );
  }
  const paper = await getPaper(projectId, paperId);
  if (paper) {
    await savePaper(projectId, {
      ...paper,
      hasFullText: pages.length > 0,
      fullTextPages: pages.length,
    });
  }
}

export async function getFullText(projectId: string, paperId: string): Promise<string[] | null> {
  const rows = await db.query<string>(P(projectId), fullTextPrefix(paperId));
  if (!rows.length) return null;
  return rows.map((r) => r.value);
}

/* ── dataset / manuscript ── */

export const saveDataset = (id: string, d: DatasetAnalysis) => db.put(P(id), "DATASET", d);
export const getDataset = (id: string) => db.get<DatasetAnalysis>(P(id), "DATASET");
export const saveManuscript = (id: string, m: Manuscript) => db.put(P(id), "MANUSCRIPT", m);
export const getManuscript = (id: string) => db.get<Manuscript>(P(id), "MANUSCRIPT");

/* ── figures & diagrams ── */

const FIGURE_ASSET_PK = (projectId: string, figureId: string) =>
  `FIG#${projectId}#${figureId}`;
/** DynamoDB items cap at 400 KB; base64 chunks stay well below that. */
const ASSET_CHUNK_CHARS = 200_000;

export const saveFigure = (projectId: string, figure: Figure) =>
  db.put(P(projectId), `FIGURE#${figure.id}`, figure);
export const getFigure = (projectId: string, figureId: string) =>
  db.get<Figure>(P(projectId), `FIGURE#${figureId}`);
export const listFigures = async (projectId: string) =>
  (await db.query<Figure>(P(projectId), "FIGURE#"))
    .map((r) => r.value)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
export async function deleteFigure(projectId: string, figureId: string) {
  await db.del(P(projectId), `FIGURE#${figureId}`);
  const pk = FIGURE_ASSET_PK(projectId, figureId);
  const chunks = await db.query<{ data: string }>(pk, "CHUNK#");
  await Promise.all(chunks.map((c) => db.del(pk, c.sk)));
  await db.del(pk, "META");
}

/** Store an uploaded image (base64) as chunked records so it fits DynamoDB. */
export async function saveFigureAsset(
  projectId: string,
  figureId: string,
  mime: string,
  base64: string,
) {
  const pk = FIGURE_ASSET_PK(projectId, figureId);
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += ASSET_CHUNK_CHARS) {
    chunks.push(base64.slice(i, i + ASSET_CHUNK_CHARS));
  }
  await Promise.all(
    chunks.map((data, i) => db.put(pk, `CHUNK#${String(i).padStart(4, "0")}`, { data })),
  );
  await db.put(pk, "META", { mime, size: base64.length, chunks: chunks.length });
  return { mime, chunks: chunks.length };
}

export async function getFigureAsset(projectId: string, figureId: string) {
  const pk = FIGURE_ASSET_PK(projectId, figureId);
  const meta = await db.get<{ mime: string; size: number; chunks: number }>(pk, "META");
  if (!meta) return null;
  const rows = await db.query<{ data: string }>(pk, "CHUNK#");
  if (rows.length !== meta.chunks) return null;
  const base64 = rows
    .sort((a, b) => a.sk.localeCompare(b.sk))
    .map((r) => r.value.data)
    .join("");
  return { mime: meta.mime, buffer: Buffer.from(base64, "base64") };
}

/* ── screening, annotations & draft edits ── */

export const saveScreening = (projectId: string, decision: ScreeningDecision) =>
  db.put(P(projectId), `SCREENING#${decision.paperId}`, decision);
export const listScreening = async (projectId: string) =>
  (await db.query<ScreeningDecision>(P(projectId), "SCREENING#")).map((r) => r.value);

export const saveAnnotation = (projectId: string, annotation: Annotation) =>
  db.put(P(projectId), `ANNOTATION#${annotation.createdAt}#${annotation.id}`, annotation);
export const listAnnotations = async (projectId: string) =>
  (await db.query<Annotation>(P(projectId), "ANNOTATION#")).map((r) => r.value);
export async function deleteAnnotation(projectId: string, annotationId: string) {
  const rows = await db.query<Annotation>(P(projectId), "ANNOTATION#");
  const row = rows.find((r) => r.value.id === annotationId);
  if (row) await db.del(P(projectId), row.sk);
  return Boolean(row);
}

export async function updateReviewMarkdown(projectId: string, markdown: string) {
  const cur = await getReview(projectId);
  if (!cur) return null;
  const next = { ...cur, markdown, editedAt: new Date().toISOString() };
  await db.put(P(projectId), "REVIEW", next);
  return next;
}

/** A manuscript's version stamp: when it was last edited, or created if never edited. */
export const manuscriptVersion = (m: { createdAt: string; editedAt?: string }) => m.editedAt ?? m.createdAt;

export class ManuscriptConflict extends Error {
  constructor(public current: Manuscript) {
    super("The draft changed since you opened it");
  }
}

/**
 * Replace the manuscript markdown. When `baseVersion` is given and the stored draft
 * has moved on since then, throws ManuscriptConflict instead of overwriting.
 */
export async function updateManuscriptMarkdown(projectId: string, markdown: string, baseVersion?: string) {
  const cur = await getManuscript(projectId);
  if (!cur) return null;
  if (baseVersion && manuscriptVersion(cur) !== baseVersion) throw new ManuscriptConflict(cur);
  const next = { ...cur, markdown, editedAt: new Date().toISOString() };
  await db.put(P(projectId), "MANUSCRIPT", next);
  return next;
}

/* ── share links, comments & integrity ── */

const SHARE_PK = (token: string) => `SHARE#${token}`;

/** Older links stored only `allowComments`; derive the permission role from it. */
export function normalizeShareLink(link: ShareLink): ShareLink {
  const permission = link.permission ?? (link.allowComments ? "comment" : "read");
  return { ...link, permission, allowComments: permission !== "read" };
}

export async function saveShareLink(link: ShareLink) {
  const normalized = normalizeShareLink(link);
  await db.put(P(normalized.projectId), `SHARE#${normalized.token}`, normalized);
  await db.put(SHARE_PK(normalized.token), "META", normalized);
}

export async function listShareLinks(projectId: string) {
  return (await db.query<ShareLink>(P(projectId), "SHARE#"))
    .map((r) => normalizeShareLink(r.value))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getShareLink(token: string) {
  const link = await db.get<ShareLink>(SHARE_PK(token), "META");
  return link ? normalizeShareLink(link) : null;
}

export async function updateShareLink(
  projectId: string,
  token: string,
  patch: { allowComments?: boolean; permission?: SharePermission },
) {
  const cur = await getShareLink(token);
  if (!cur || cur.projectId !== projectId) return null;
  const permission =
    patch.permission ??
    (patch.allowComments === undefined ? cur.permission : patch.allowComments ? "comment" : "read");
  const next: ShareLink = { ...cur, permission, allowComments: permission !== "read" };
  await saveShareLink(next);
  return next;
}

export async function deleteShareLink(projectId: string, token: string) {
  const cur = await getShareLink(token);
  if (!cur || cur.projectId !== projectId) return false;
  await db.del(P(projectId), `SHARE#${token}`);
  await db.del(SHARE_PK(token), "META");
  return true;
}

export async function saveComment(projectId: string, comment: Comment) {
  await db.put(P(projectId), `COMMENT#${comment.createdAt}#${comment.id}`, comment);
}

export async function listComments(projectId: string) {
  return (await db.query<Comment>(P(projectId), "COMMENT#"))
    .map((r) => r.value)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function deleteComment(projectId: string, commentId: string) {
  const rows = await db.query<Comment>(P(projectId), "COMMENT#");
  const row = rows.find((r) => r.value.id === commentId);
  if (row) await db.del(P(projectId), row.sk);
  return Boolean(row);
}

export const saveIntegrity = (projectId: string, result: IntegrityResult) =>
  db.put(P(projectId), `INTEGRITY#${result.paperId}`, result);

export async function listIntegrity(projectId: string) {
  return (await db.query<IntegrityResult>(P(projectId), "INTEGRITY#")).map((r) => r.value);
}

/* ── notes ── */

export const saveNote = (id: string, n: Note) => db.put(P(id), `NOTE#${n.createdAt}#${n.id}`, n);
export const listNotes = async (id: string) =>
  (await db.query<Note>(P(id), "NOTE#")).map((r) => r.value);

/* ── workflow log (rendered as the live pipeline trace) ── */

export async function log(
  projectId: string,
  step: string,
  message: string,
  opts: { primitive?: string; level?: LogEntry["level"] } = {},
) {
  const entry: LogEntry = {
    at: now(),
    step,
    primitive: opts.primitive ?? null,
    message,
    level: opts.level ?? "info",
  };
  await db.put(P(projectId), `LOG#${entry.at}#${Math.random().toString(36).slice(2, 7)}`, entry);
}

/* ── bundle ── */

export async function getBundle(id: string): Promise<ProjectBundle | null> {
  const all = await db.query<unknown>(P(id));
  const meta = all.find((r) => r.sk === "META");
  if (!meta) return null;
  const pick = <T>(sk: string) => (all.find((r) => r.sk === sk)?.value as T | undefined) ?? null;
  const pref = <T>(prefix: string) =>
    all.filter((r) => r.sk.startsWith(prefix)).map((r) => r.value as T);

  const insights: Record<string, PaperInsight> = {};
  for (const i of pref<PaperInsight>("INSIGHT#")) insights[i.paperId] = i;

  return {
    project: meta.value as Project,
    papers: pref<Paper>("PAPER#").sort(
      (a, b) => Number(b.pinned) - Number(a.pinned) || b.citations - a.citations,
    ),
    insights,
    progress: pick("PROGRESS") ?? { analyzed: 0, total: 0, batches: 0 },
    graph: pick("GRAPH"),
    gaps: pick<Gap[]>("GAPS") ?? [],
    review: pick("REVIEW"),
    notes: pref<Note>("NOTE#").reverse(),
    memory: pick("MEMORY"),
    monitor: pick("MONITOR"),
    dataset: pick("DATASET"),
    manuscript: pick("MANUSCRIPT"),
    figures: pref<Figure>("FIGURE#").sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    screening: pref<ScreeningDecision>("SCREENING#"),
    annotations: pref<Annotation>("ANNOTATION#").sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    shareLinks: pref<ShareLink>("SHARE#").sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    comments: pref<Comment>("COMMENT#").sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    integrity: pref<IntegrityResult>("INTEGRITY#"),
    log: pref<LogEntry>("LOG#").slice(-200),
  };
}

/* ── billing ── */

const B = (accountId: string) => `BILLING#${accountId}`;
const C = (customerId: string) => `CUSTOMER#${customerId}`;
const S = (subscriptionId: string) => `SUB#${subscriptionId}`;

export async function saveBillingCustomer(customer: BillingCustomer) {
  await db.put(B(customer.accountId), "CUSTOMER", customer);
  await db.put(C(customer.customerId), "ACCOUNT", { accountId: customer.accountId });
}

export const getBillingCustomer = (accountId: string) =>
  db.get<BillingCustomer>(B(accountId), "CUSTOMER");

export const getAccountByCustomer = async (customerId: string) =>
  (await db.get<{ accountId: string }>(C(customerId), "ACCOUNT"))?.accountId ?? null;

export async function saveSubscription(subscription: Subscription) {
  const existing = await getSubscription(subscription.id);
  if (existing && existing.updatedAt > subscription.updatedAt) return existing;
  await db.put(B(subscription.accountId), `SUBSCRIPTION#${subscription.id}`, subscription);
  await db.put(S(subscription.id), "META", subscription);
  await db.put(S(subscription.id), "ACCOUNT", { accountId: subscription.accountId });
  return subscription;
}

export const getSubscription = (subscriptionId: string) =>
  db.get<Subscription>(S(subscriptionId), "META");

export const getAccountBySubscription = async (subscriptionId: string) =>
  (await db.get<{ accountId: string }>(S(subscriptionId), "ACCOUNT"))?.accountId ?? null;

export const listSubscriptions = async (accountId: string) =>
  (await db.query<Subscription>(B(accountId), "SUBSCRIPTION#")).map((r) => r.value);
