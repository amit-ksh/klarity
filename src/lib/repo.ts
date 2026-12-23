import "server-only";
import { randomBytes } from "node:crypto";
import * as files from "./files";
import { deleteHistory } from "./history";
import { deleteLive } from "./live";
import { db } from "./store";
import { CommentSchema } from "./schemas";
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
  MemberRole,
  Paper,
  PaperAssignment,
  PaperInsight,
  Project,
  ProjectBundle,
  ProjectInvite,
  ProjectMember,
  ProjectRole,
  Review,
  ScreeningDecision,
  ScreeningVote,
  ShareLink,
  SharePermission,
  Subscription,
} from "./schemas";

const P = (id: string) => `P#${id}`;
const INDEX = "PROJECTS";

export const now = () => new Date().toISOString();
let lastMs = 0;
let sameMs = 0;
/** Sorts by time, also within a millisecond on one server, and the random part can't be guessed. */
export function uid(prefix = "") {
  const ms = Date.now();
  sameMs = ms === lastMs ? sameMs + 1 : 0;
  lastMs = ms;
  return `${prefix}${ms.toString(36)}${sameMs.toString(36).padStart(3, "0")}${randomBytes(8).toString("hex")}`;
}

/* ── projects ── */

const indexSk = (p: Pick<Project, "id" | "createdAt">) => `${p.createdAt}#${p.id}`;

export async function createProject(p: Project) {
  await db.put(P(p.id), "META", p);
  await db.put(INDEX, indexSk(p), { id: p.id, ownerId: p.ownerId ?? null });
  if (p.ownerId) await db.put(U(p.ownerId), ownedSk(p), { id: p.id });
}

export async function getProject(id: string, opts: { consistent?: boolean } = {}) {
  return db.get<Project>(P(id), "META", opts);
}

export async function updateProject(id: string, patch: Partial<Project>) {
  const cur = await getProject(id);
  if (!cur) return null;
  const next = { ...cur, ...patch, updatedAt: now() };
  await db.put(P(id), "META", next);
  return next;
}

/** True for the first caller only, for things that may happen once per project. */
export const markOnce = (projectId: string, what: string) => db.create(P(projectId), `ONCE#${what}`, { at: now() });

async function withCounts(project: Project) {
  const [paperCount, progress] = await Promise.all([
    db.count(P(project.id), "PAPER#"),
    getProgress(project.id),
  ]);
  return { ...project, paperCount, analyzed: progress.analyzed };
}

const ownedSk = (p: Pick<Project, "id" | "createdAt">) => `OWNED#${p.createdAt}#${p.id}`;
const exists = (p: Project | null): p is Project => p !== null;

const OWNERS_DONE = { pk: "PROJECTS_META", sk: "OWNERS_INDEXED" };
/** While a release rolls out, the version before it may still add projects without their index rows. */
const ROLLOUT_MS = 3_600_000;

/** Run `fn` for every item, `limit` at a time. */
async function each<T>(items: T[], limit: number, fn: (item: T) => Promise<unknown>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await fn(item);
    }),
  );
}

/**
 * Give every project from before owners had index rows its row, for all owners at once.
 * The first list after a release does this. It is repeated for an hour and then never
 * again, so what one person's first visit costs doesn't grow with everyone else's projects.
 */
async function indexOwners() {
  const done = await db.get<{ at: number }>(OWNERS_DONE.pk, OWNERS_DONE.sk);
  if (done && Date.now() - done.at > ROLLOUT_MS) return;
  const rows = await db.query<{ id: string; ownerId?: string | null }>(INDEX);
  await each(
    rows.filter((r) => r.value.ownerId === undefined),
    25,
    async ({ sk, value }) => {
      const project = await getProject(value.id);
      if (project?.ownerId) await db.put(U(project.ownerId), ownedSk(project), { id: project.id });
      if (project) await db.put(INDEX, sk, { id: project.id, ownerId: project.ownerId ?? null });
    },
  );
  await db.create(OWNERS_DONE.pk, OWNERS_DONE.sk, { at: Date.now() });
}

/** Projects owned by one person, newest first, read through their own index rows. */
export async function listOwnedProjects(
  ownerId: string,
  opts: { consistent?: boolean } = {},
): Promise<Project[]> {
  if (!(await db.get(U(ownerId), "INDEXED"))) {
    await indexOwners();
    await db.put(U(ownerId), "INDEXED", { at: now() });
  }
  const rows = await db.query<{ id: string }>(U(ownerId), "OWNED#", opts);
  const projects = await Promise.all(rows.reverse().map(({ value }) => getProject(value.id, opts)));
  return projects.filter(exists).filter((p) => p.ownerId === ownerId);
}

/** The same, with paper counts and progress for display. */
export const listProjects = async (ownerId: string) =>
  Promise.all((await listOwnedProjects(ownerId)).map(withCounts));

/** Everything a person can open: their own projects plus the ones shared with them. */
export async function listAccessibleProjects(userId: string) {
  const [owned, memberships] = await Promise.all([
    listProjects(userId),
    db.query<{ projectId: string }>(U(userId), "PROJECT#"),
  ]);
  const shared = await Promise.all(
    memberships.map(async ({ value }) => {
      const [project, member] = await Promise.all([
        getProject(value.projectId),
        getMember(value.projectId, userId),
      ]);
      if (!project || !member || project.ownerId === userId) return null;
      return { ...(await withCounts(project)), role: member.role };
    }),
  );
  return [
    ...owned.map((p) => ({ ...p, role: "owner" as ProjectRole })),
    ...shared.filter((p): p is NonNullable<typeof p> => p !== null),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteProject(id: string) {
  // Ownership, membership and invite rows live partly outside the project's own partition.
  const project = await getProject(id);
  if (project?.ownerId) await db.del(U(project.ownerId), ownedSk(project));
  const [members, invites] = await Promise.all([
    db.query<ProjectMember>(P(id), "MEMBER#"),
    listInvites(id),
  ]);
  await Promise.all([
    ...members.map((m) => db.del(U(m.value.userId), `PROJECT#${id}`)),
    ...invites.map((i) => db.del(INVITE_PK(i.token), "META")),
    deleteHistory(id),
    deleteLive(id),
    db.query(`REFPAIRS#${id}`).then((rows) => Promise.all(rows.map((r) => db.del(`REFPAIRS#${id}`, r.sk)))),
  ]);
  const all = await db.query(P(id));
  const idsOf = (prefix: string) => all.filter((r) => r.sk.startsWith(prefix)).map((r) => r.sk.slice(prefix.length));
  await files.deleteProjectFiles(id, idsOf("PAPER#"), idsOf("FIGURE#"));
  await Promise.all(all.map((r) => db.del(P(id), r.sk)));
  if (project) await db.del(INDEX, indexSk(project));
}

/* ── team ── */

const U = (userId: string) => `USER#${userId}`;
const INVITE_PK = (token: string) => `INVITE#${token}`;

export const getMember = (projectId: string, userId: string) =>
  db.get<ProjectMember>(P(projectId), `MEMBER#${userId}`);

/** The owner first (even if they never opened the Team tab), then members by join date. */
function sortMembers(project: Project, rows: ProjectMember[]): ProjectMember[] {
  if (!project.ownerId) return [];
  const owner = rows.find((m) => m.userId === project.ownerId) ?? {
    userId: project.ownerId,
    name: "Project owner",
    email: null,
    role: "owner" as const,
    addedAt: project.createdAt,
  };
  return [
    { ...owner, role: "owner" },
    ...rows
      .filter((m) => m.userId !== project.ownerId)
      .sort((a, b) => a.addedAt.localeCompare(b.addedAt)),
  ];
}

export async function listMembers(project: Project) {
  const rows = await db.query<ProjectMember>(P(project.id), "MEMBER#");
  return sortMembers(project, rows.map((r) => r.value));
}

export async function saveMember(projectId: string, member: ProjectMember) {
  await db.put(P(projectId), `MEMBER#${member.userId}`, member);
  // The owner's projects are found by ownerId, so only members need the reverse index.
  if (member.role !== "owner") {
    await db.put(U(member.userId), `PROJECT#${projectId}`, { projectId });
  }
}

/** Removes access first. Their comments and screening decisions stay as a record. */
export async function removeMember(projectId: string, userId: string) {
  await db.del(P(projectId), `MEMBER#${userId}`);
  await db.del(U(userId), `PROJECT#${projectId}`);
  // What they wrote stays behind with their name, so remember where, in case they delete their account.
  await db.put(U(userId), `LEFT#${projectId}`, { projectId });
  const mine = (await listAssignments(projectId)).filter((a) => a.userId === userId);
  await Promise.all(mine.map((a) => assignPaper(projectId, a.paperId, null)));
}

export async function saveInvite(invite: ProjectInvite) {
  await db.put(P(invite.projectId), `INVITE#${invite.token}`, invite);
  await db.put(INVITE_PK(invite.token), "META", invite);
}

const live = (invite: ProjectInvite | null) =>
  invite && Date.parse(invite.expiresAt) > Date.now() ? invite : null;

/** Unexpired, unused invites for a project. */
export async function listInvites(projectId: string) {
  const rows = await db.query<ProjectInvite>(P(projectId), "INVITE#");
  return rows
    .map((r) => r.value)
    .filter((i) => live(i))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const getInvite = async (token: string) =>
  live(await db.get<ProjectInvite>(INVITE_PK(token), "META"));

/** Use up an invite. Atomic, so a link opened twice at once admits only one person. */
export async function takeInvite(token: string) {
  const invite = await db.take<ProjectInvite>(INVITE_PK(token), "META");
  if (invite) await db.del(P(invite.projectId), `INVITE#${token}`);
  return live(invite);
}

export async function deleteInvite(projectId: string, token: string) {
  const invite = await db.get<ProjectInvite>(P(projectId), `INVITE#${token}`);
  if (!invite) return false;
  await db.del(INVITE_PK(token), "META");
  await db.del(P(projectId), `INVITE#${token}`);
  return true;
}

export const listAssignments = async (projectId: string) =>
  (await db.query<PaperAssignment>(P(projectId), "ASSIGN#")).map((r) => r.value);

export async function assignPaper(
  projectId: string,
  paperId: string,
  assignment: Omit<PaperAssignment, "paperId"> | null,
) {
  const sk = `ASSIGN#${paperId}`;
  if (assignment) await db.put(P(projectId), sk, { paperId, ...assignment });
  else await db.del(P(projectId), sk);
}

export async function setMemberRole(projectId: string, userId: string, role: MemberRole) {
  const member = await getMember(projectId, userId);
  if (!member || member.role === "owner") return null;
  const next = { ...member, role };
  await saveMember(projectId, next);
  return next;
}

/* ── papers & insights ── */

export const savePaper = (projectId: string, paper: Paper) =>
  db.put(P(projectId), `PAPER#${paper.id}`, paper);
export const getPaper = (projectId: string, paperId: string) =>
  db.get<Paper>(P(projectId), `PAPER#${paperId}`);
export const listPapers = async (projectId: string) =>
  (await db.query<Paper>(P(projectId), "PAPER#")).map((r) => r.value);

export const countRows = (projectId: string, prefix: string) => db.count(P(projectId), prefix);
export const countPapers = (projectId: string) => db.count(P(projectId), "PAPER#");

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

/** Where page text was kept before it moved out of the project's partition. */
const LEGACY_TEXT = "FULLTEXT#";

export async function saveFullText(projectId: string, paperId: string, pages: string[]) {
  await files.saveText(projectId, paperId, pages);
  const legacy = await db.query(P(projectId), `${LEGACY_TEXT}${paperId}#`);
  await Promise.all(legacy.map((r) => db.del(P(projectId), r.sk)));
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
  const pages = await files.readText(projectId, paperId);
  if (pages) return pages;
  const legacy = await db.query<string>(P(projectId), `${LEGACY_TEXT}${paperId}#`);
  return legacy.length ? legacy.map((r) => r.value) : null;
}

/**
 * Move page text out of the project's partition, once per project. Each paper is copied
 * before its old rows go, so an interrupted move loses nothing and is picked up again.
 */
async function moveLegacyText(projectId: string, rows: { sk: string; value: unknown }[]) {
  const papers = new Map<string, { sk: string; value: string }[]>();
  for (const row of rows) {
    const paperId = row.sk.slice(LEGACY_TEXT.length, row.sk.lastIndexOf("#"));
    papers.set(paperId, [...(papers.get(paperId) ?? []), row as { sk: string; value: string }]);
  }
  for (const [paperId, pages] of papers) {
    if (!(await files.readText(projectId, paperId))) {
      await files.saveText(projectId, paperId, pages.map((p) => p.value));
    }
    await Promise.all(pages.map((p) => db.del(P(projectId), p.sk)));
  }
}

/* ── dataset / manuscript ── */

export const saveDataset = (id: string, d: DatasetAnalysis) => db.put(P(id), "DATASET", d);
export const getDataset = (id: string) => db.get<DatasetAnalysis>(P(id), "DATASET");
export const getManuscript = (id: string) => db.get<Manuscript>(P(id), "MANUSCRIPT");

/* ── figures & diagrams ── */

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
  await files.deleteImage(projectId, figureId);
}

/* ── screening, annotations & draft edits ── */

export const saveScreening = (projectId: string, decision: ScreeningDecision) =>
  db.put(P(projectId), `SCREENING#${decision.paperId}`, decision);
export const listScreening = async (projectId: string) =>
  (await db.query<ScreeningDecision>(P(projectId), "SCREENING#")).map((r) => r.value);

const saveVote = (projectId: string, vote: ScreeningVote) =>
  db.put(P(projectId), `VOTE#${vote.paperId}#${vote.userId}`, vote);
const listVotes = async (projectId: string, paperId: string) =>
  (await db.query<ScreeningVote>(P(projectId), `VOTE#${paperId}#`)).map((r) => r.value);

/**
 * Record one reviewer's decision and recompute the combined one: agreement sets it,
 * disagreement leaves the paper undecided and flags a conflict.
 */
export async function voteScreening(project: Project, vote: ScreeningVote): Promise<ScreeningDecision> {
  const [current, earlier] = await Promise.all([
    db.get<ScreeningDecision>(P(project.id), `SCREENING#${vote.paperId}`),
    listVotes(project.id, vote.paperId),
  ]);

  // Decisions made before votes existed were the owner's: keep them as the owner's vote.
  if (current && current.decision !== "undecided" && !current.resolvedBy && !earlier.length && project.ownerId) {
    const owner = await getMember(project.id, project.ownerId);
    await saveVote(project.id, {
      ...current,
      userId: project.ownerId,
      userName: owner?.name ?? "Project owner",
    });
  }
  await saveVote(project.id, vote);

  // Re-saving the same opinion must not reopen a settled disagreement.
  const mine = earlier.find((v) => v.userId === vote.userId);
  if (current?.resolvedBy && mine?.decision === vote.decision) return current;

  const votes = (await listVotes(project.id, vote.paperId)).filter((v) => v.decision !== "undecided");
  const opinions = new Set(votes.map((v) => v.decision));
  const agreed = opinions.size === 1 ? votes[0].decision : "undecided";
  // Show the reason of someone who holds the agreed view: this voter unless they just reset.
  const voice = votes.find((v) => v.userId === vote.userId) ?? votes[0] ?? vote;
  const next: ScreeningDecision = {
    paperId: vote.paperId,
    decision: agreed,
    reason: voice.reason,
    notes: voice.notes,
    updatedAt: vote.updatedAt,
    conflict: opinions.size > 1,
    resolvedBy: null,
  };
  await saveScreening(project.id, next);
  return next;
}

/** Settle a disagreement. Every reviewer's own decision is kept. */
export async function resolveScreening(project: Project, vote: ScreeningVote): Promise<ScreeningDecision> {
  const next: ScreeningDecision = {
    paperId: vote.paperId,
    decision: vote.decision,
    reason: vote.reason,
    notes: vote.notes,
    updatedAt: vote.updatedAt,
    conflict: false,
    resolvedBy: vote.userName,
  };
  await saveScreening(project.id, next);
  return next;
}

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

export const shareLinkExpired = (link: ShareLink) =>
  Boolean(link.expiresAt && Date.parse(link.expiresAt) <= Date.now());

async function storedShareLink(token: string) {
  const link = await db.get<ShareLink>(SHARE_PK(token), "META");
  return link ? normalizeShareLink(link) : null;
}

/** The link behind a token, if it still works. */
export async function getShareLink(token: string) {
  const link = await storedShareLink(token);
  return link && !shareLinkExpired(link) ? link : null;
}

export async function updateShareLink(
  projectId: string,
  token: string,
  patch: { allowComments?: boolean; permission?: SharePermission },
) {
  const cur = await storedShareLink(token);
  if (!cur || cur.projectId !== projectId) return null;
  const permission =
    patch.permission ??
    (patch.allowComments === undefined ? cur.permission : patch.allowComments ? "comment" : "read");
  const next: ShareLink = { ...cur, permission, allowComments: permission !== "read" };
  await saveShareLink(next);
  return next;
}

export async function deleteShareLink(projectId: string, token: string) {
  const cur = await storedShareLink(token);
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
    .map((r) => withDefaults(r.value))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Bundles store comments as written, so fill in fields added after the older ones. */
const withDefaults = (comment: Comment): Comment => CommentSchema.parse(comment);

/** Keep the mentions that name a current member and really appear in the text. */
export async function validMentions(project: Project, body: string, userIds: string[]): Promise<string[]> {
  if (!userIds.length) return [];
  const members = await listMembers(project);
  return members.filter((m) => userIds.includes(m.userId) && body.includes(`@${m.name}`)).map((m) => m.userId);
}

/** Delete a comment together with its replies. */
export async function deleteComment(projectId: string, commentId: string) {
  const rows = await db.query<Comment>(P(projectId), "COMMENT#");
  const thread = rows.filter((r) => r.value.id === commentId || r.value.parentId === commentId);
  await Promise.all(thread.map((r) => db.del(P(projectId), r.sk)));
  return thread.some((r) => r.value.id === commentId);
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
  await db.put(P(projectId), `LOG#${entry.at}#${Math.random().toString(36).slice(2, 7)}`, entry, {
    // The whole project loads at once, and the log only shows its last 200 lines.
    expiresAt: Date.now() + 90 * 86_400_000,
  });
}

/* ── bundle ── */

export async function getBundle(id: string): Promise<ProjectBundle | null> {
  // Read the status first. Reading everything takes a moment, and a status newer than the
  // rows around it would claim that work is done whose results are missing here.
  const project = await getProject(id);
  if (!project) return null;
  const all = await db.query<unknown>(P(id));
  const legacyText = all.filter((r) => r.sk.startsWith(LEGACY_TEXT));
  if (legacyText.length) {
    // Opening the project must not depend on the move; the old rows still work.
    await moveLegacyText(id, legacyText).catch((e) => console.warn("[repo] moving PDF text failed:", (e as Error).message));
  }
  const pick = <T>(sk: string) => (all.find((r) => r.sk === sk)?.value as T | undefined) ?? null;
  const pref = <T>(prefix: string) =>
    all.filter((r) => r.sk.startsWith(prefix)).map((r) => r.value as T);

  const insights: Record<string, PaperInsight> = {};
  for (const i of pref<PaperInsight>("INSIGHT#")) insights[i.paperId] = i;

  return {
    project,
    viewer: null,
    members: sortMembers(project, pref<ProjectMember>("MEMBER#")),
    assignments: pref<PaperAssignment>("ASSIGN#"),
    votes: pref<ScreeningVote>("VOTE#"),
    referenceLink: pick("REFLINK"),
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
    comments: pref<Comment>("COMMENT#").map(withDefaults).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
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
