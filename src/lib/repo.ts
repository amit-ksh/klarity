import "server-only";
import { db } from "./store";
import type {
  EvidenceGraph,
  Gap,
  LogEntry,
  MemoryDigest,
  MonitorState,
  Note,
  Paper,
  PaperInsight,
  Project,
  ProjectBundle,
  Review,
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

export async function listProjects() {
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
  return projects.filter((p): p is NonNullable<typeof p> => p !== null);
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
    log: pref<LogEntry>("LOG#").slice(-200),
  };
}
