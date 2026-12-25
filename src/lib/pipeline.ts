import "server-only";
import * as repo from "./repo";
import { getEntitlement } from "./billing";
import { cacheKey, readCache, SEARCH_TTL_MS, writeCache } from "./cache";
import { embedLine } from "./embeds";
import { saveGenerated } from "./history";
import { notifyNewPapers } from "./notifications";
import { searchLiterature, SourceRateLimited } from "./sources";
import {
  analyzePaper,
  buildEvidenceGraph,
  digestMemory,
  finalizeReviewDraft,
  findGaps,
  writeManuscript,
  writeReview,
  writeReviewDraft,
  type ReviewDraft,
  type ReviewVariant,
} from "./ai/intelligence";
import { PaperSchema } from "./schemas";
import type {
  DatasetAnalysis,
  Manuscript,
  MemoryDigest,
  MonitorState,
  Paper,
  PaperInsight,
  Project,
  Review,
} from "./schemas";

export { SourceRateLimited };
export type { ReviewVariant };

/** Thrown when discovery finds nothing — not worth retrying (fail fast). */
export class EmptyDiscoveryError extends Error {
  constructor() {
    super("No literature found for this question — try rephrasing it.");
  }
}

export const REVIEW_VARIANTS: ReviewVariant[] = ["thematic", "debate"];

/** Deterministic 50/50 variant pick for the inline runtime (Inngest uses group.experiment). */
export function pickVariant(seed: string): ReviewVariant {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h) % 2 === 0 ? "thematic" : "debate";
}

/* ── stage 1–3: validate · discover · save ─────────────────────────── */

export async function validateProject(projectId: string): Promise<Project> {
  const project = await repo.getProject(projectId);
  if (!project) throw new Error(`Project ${projectId} not found`);
  return project;
}

const DISCOVERY_LIMIT = 12;

/**
 * Find papers for a new project, reusing a search for the same question from the last day.
 * The research monitor searches directly instead: it exists to notice new papers.
 */
export async function discover(project: Project): Promise<Paper[]> {
  const normalized = project.question.trim().toLowerCase().replace(/\s+/g, " ");
  const key = cacheKey(normalized, DISCOVERY_LIMIT);
  // Fixtures are already instant, and a stale copy would hide edits to them.
  const cacheable = process.env.KLARITY_FIXTURES !== "1";
  const hit = cacheable ? await readCache<Paper[]>("SEARCH", key) : null;
  if (hit) {
    await repo.log(project.id, "discover-literature", "Reused a recent search for this question", {
      primitive: "cache",
    });
    const addedAt = new Date().toISOString();
    return hit.data.map((paper) => ({ ...paper, addedAt }));
  }
  const { papers } = await searchLiterature(project.question, { limit: DISCOVERY_LIMIT });
  if (cacheable && papers.length) await writeCache("SEARCH", key, papers, SEARCH_TTL_MS);
  return papers;
}

export async function saveLibrary(projectId: string, papers: Paper[], fromMonitor = false) {
  const sorted = [...papers].sort((a, b) => b.citations - a.citations);
  const top = new Set(sorted.slice(0, 3).map((p) => p.id));
  for (const paper of papers) {
    await repo.savePaper(projectId, {
      ...paper,
      pinned: !fromMonitor && top.has(paper.id),
      fromMonitor,
    });
  }
}

/** Normalised keys used to detect a paper that is already in a library. */
export const titleKey = (title: string) => title.trim().toLowerCase().replace(/\s+/g, " ");
export const urlKey = (url: string | null | undefined) =>
  url ? url.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "") : null;

/**
 * Add researcher-selected papers (from Explore) to a project library.
 * Deduplicates against the existing library by id, DOI/URL and title.
 */
export async function addToLibrary(
  projectId: string,
  incoming: Paper[],
  /** Places left in the library; papers beyond that are left out. */
  room = Infinity,
): Promise<{ added: Paper[]; skipped: number; overLimit: number }> {
  const existing = await repo.listPapers(projectId);
  const ids = new Set(existing.map((p) => p.id));
  const titles = new Set(existing.map((p) => titleKey(p.title)));
  const urls = new Set(existing.map((p) => urlKey(p.url)).filter((u): u is string => Boolean(u)));

  const added: Paper[] = [];
  let skipped = 0;
  let overLimit = 0;
  for (const raw of incoming) {
    const title = titleKey(raw.title);
    const url = urlKey(raw.url);
    if (!title || ids.has(raw.id) || titles.has(title) || (url && urls.has(url))) {
      skipped++;
      continue;
    }
    if (added.length >= room) {
      overLimit++;
      continue;
    }
    ids.add(raw.id);
    titles.add(title);
    if (url) urls.add(url);
    const paper = PaperSchema.parse({
      ...raw,
      addedAt: new Date().toISOString(),
      pinned: false,
      fromMonitor: false,
      hasFullText: false,
      fullTextPages: 0,
    });
    await repo.savePaper(projectId, paper);
    added.push(paper);
  }

  if (added.length) {
    const progress = await repo.getProgress(projectId);
    await repo.saveProgress(projectId, { ...progress, total: progress.total + added.length });
    await repo.log(
      projectId,
      "explore-ingest",
      `Added ${added.length} paper${added.length === 1 ? "" : "s"} from Explore`,
      { primitive: "api" },
    );
  }
  return { added, skipped, overLimit };
}

export async function initProgress(projectId: string, total: number) {
  await repo.saveProgress(projectId, { analyzed: 0, total, batches: 0 });
}

/* ── stage 4: fan-out analysis ─────────────────────────────────────── */

/** How an analysis was produced, for the pipeline log. */
export const analysisLabel = (i: PaperInsight) => (i.cached ? `${i.engine}, cached` : i.engine);

export async function analyzeOne(
  project: Project,
  paperId: string,
  opts: { fresh?: boolean } = {},
): Promise<PaperInsight> {
  const projectId = project.id;
  const paper = await repo.getPaper(projectId, paperId);
  if (!paper) throw new Error(`Paper ${paperId} not found in project ${projectId}`);
  const text = await repo.getFullText(projectId, paperId);
  const insight = await analyzePaper(paper, text, { ownerId: project.ownerId, fresh: opts.fresh });
  await repo.saveInsight(projectId, insight);
  return insight;
}

/** Re-run one paper's analysis. `fresh` ignores the cached result and replaces it. */
export async function reanalyzeOne(projectId: string, paperId: string, fresh = false) {
  const project = await repo.getProject(projectId);
  if (!project) throw new Error(`Project ${projectId} not found`);
  const insight = await analyzeOne(project, paperId, { fresh });
  await repo.log(
    projectId,
    "reanalyze-paper",
    `Re-analysed ${paperId} from its ${insight.fullTextUsed ? "full text" : "abstract"} (${analysisLabel(insight)})`,
    { primitive: "step.run" },
  );
  return insight;
}

/** The batch ledger: one progress write per batch instead of per paper. */
export async function tallyAnalyses(projectId: string, batchSize: number) {
  return repo.tallyAnalyses(projectId, batchSize);
}

/** Inline equivalent of the fan-out: analyse with concurrency 3, like the Inngest limit. */
export async function analyzeAll(project: Project, papers: Paper[]) {
  const projectId = project.id;
  const queue = [...papers];
  const worker = async () => {
    for (;;) {
      const paper = queue.shift();
      if (!paper) return;
      try {
        const insight = await analyzeOne(project, paper.id);
        await repo.log(projectId, "analyze-paper", `Analysed “${paper.title}” (${analysisLabel(insight)})`, {
          primitive: "step.run",
        });
      } catch (e) {
        console.warn(`[pipeline] analysis failed for ${paper.id}:`, (e as Error).message);
      }
      await tallyAnalyses(projectId, 1);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

/* ── stage 5–6: approval · synthesis (each stage = one Inngest step) ─ */

export async function buildGraphStep(projectId: string) {
  const project = await repo.getProject(projectId);
  if (!project) throw new Error(`Project ${projectId} not found`);
  const [papers, insights] = await Promise.all([
    repo.listPapers(projectId),
    repo.listInsights(projectId),
  ]);
  const graph = await buildEvidenceGraph(project.question, papers, insights);
  await repo.saveGraph(projectId, graph);
  await repo.log(
    projectId,
    "evidence-graph",
    `Built evidence graph: ${graph.themes.length} themes (${graph.engine})`,
    { primitive: "step.run" },
  );
  return graph;
}

export async function findGapsStep(projectId: string) {
  const project = await repo.getProject(projectId);
  if (!project) throw new Error(`Project ${projectId} not found`);
  const [papers, insights, graph] = await Promise.all([
    repo.listPapers(projectId),
    repo.listInsights(projectId),
    repo.getGraph(projectId),
  ]);
  if (!graph) throw new Error("Evidence graph missing — build it before finding gaps");
  const gaps = await findGaps(project.question, papers, insights, graph);
  await repo.saveGaps(projectId, gaps);
  await repo.log(projectId, "gap-finder", `Found ${gaps.length} research gaps`, {
    primitive: "step.run",
  });
  return gaps;
}

async function loadReviewContext(projectId: string) {
  const project = await repo.getProject(projectId);
  if (!project) throw new Error(`Project ${projectId} not found`);
  const [papersRaw, insights, graph, gaps] = await Promise.all([
    repo.listPapers(projectId),
    repo.listInsights(projectId),
    repo.getGraph(projectId),
    repo.getGaps(projectId),
  ]);
  // Match the library order so citation numbers map to the papers the UI shows.
  const papers = [...papersRaw].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || b.citations - a.citations,
  );
  if (!graph) throw new Error("Evidence graph missing");
  return { question: project.question, papers, insights, graph, gaps };
}

/**
 * Durable step 1 of the review: the LLM draft alone. Each LLM call gets its own
 * function invocation so a slow model never pushes one request past the route's
 * maxDuration. Returns null when a saved review can be reused.
 */
export async function writeReviewDraftStep(
  projectId: string,
  variant: ReviewVariant,
): Promise<ReviewDraft | null> {
  // Inngest may retry a step after its side effects (review saved + log) have
  // completed but before the step result is acknowledged. Reuse the saved
  // review instead of paying for another LLM call and looping forever.
  const existing = await repo.getReview(projectId);
  if (existing && existing.variant === variant) {
    await repo.log(projectId, "write-review", `Reusing saved ${variant} review`, {
      primitive: "step.run",
      level: "warn",
    });
    return null;
  }
  const ctx = await loadReviewContext(projectId);
  return writeReviewDraft(variant, ctx.question, ctx.papers, ctx.insights, ctx.graph, ctx.gaps);
}

/** Durable step 2: citation check (at most one stricter retry), references, save. */
export async function finalizeReviewStep(
  projectId: string,
  variant: ReviewVariant,
  experimentRunId: string | null,
  draft: ReviewDraft | null,
): Promise<Review> {
  const existing = await repo.getReview(projectId);
  if (existing && existing.variant === variant) return existing;
  const ctx = await loadReviewContext(projectId);
  const review = draft
    ? await finalizeReviewDraft(variant, ctx.question, ctx.papers, ctx.insights, ctx.graph, ctx.gaps, draft)
    : await writeReview(variant, ctx.question, ctx.papers, ctx.insights, ctx.graph, ctx.gaps);
  const withRun: Review = { ...review, experimentRunId };
  await saveGenerated(projectId, "review", withRun);
  await repo.log(
    projectId,
    "write-review",
    `Wrote ${variant} review — coverage ${(review.coverage * 100).toFixed(0)}% (${review.engine})`,
    { primitive: "group.experiment" },
  );
  return withRun;
}

export async function writeReviewStep(
  projectId: string,
  variant: ReviewVariant,
  experimentRunId: string | null = null,
): Promise<Review> {
  const draft = await writeReviewDraftStep(projectId, variant);
  return finalizeReviewStep(projectId, variant, experimentRunId, draft);
}

export async function finalizeProject(projectId: string, review: Review) {
  await startMonitorState(projectId);
  // Last, so that a project that says it is ready has everything in place.
  await repo.updateProject(projectId, { status: "ready" });
  return review;
}

/* ── full manuscript ───────────────────────────────────────────────── */

export async function writeManuscriptStep(projectId: string): Promise<Manuscript> {
  const project = await repo.getProject(projectId);
  if (!project) throw new Error(`Project ${projectId} not found`);
  await repo.updateProject(projectId, { status: "writing", error: null });
  try {
    const [papersRaw, insights, graph, gaps, review, memory, dataset] = await Promise.all([
      repo.listPapers(projectId),
      repo.listInsights(projectId),
      repo.getGraph(projectId),
      repo.getGaps(projectId),
      repo.getReview(projectId),
      repo.getMemory(projectId),
      repo.getDataset(projectId),
    ]);
    const papers = [...papersRaw].sort(
      (a, b) => Number(b.pinned) - Number(a.pinned) || b.citations - a.citations,
    );
    if (!review) throw new Error("Write the literature review before the full paper");
    if (!graph) throw new Error("Evidence graph missing");
    const manuscript = await writeManuscript({
      project,
      papers,
      insights,
      graph,
      gaps,
      review,
      memory,
      dataset,
    });
    const figures = await repo.listFigures(projectId);
    let markdown = manuscript.markdown;
    if (figures.length) {
      // The author moves these to where they belong in the text.
      markdown = `${markdown.trimEnd()}\n\n## Figures\n\n${figures.map(embedLine).join("\n\n")}`;
    }
    const finalManuscript = { ...manuscript, markdown };
    await saveGenerated(projectId, "manuscript", finalManuscript);
    await repo.log(
      projectId,
      "write-manuscript",
      `Drafted full manuscript (${manuscript.engine})`,
      { primitive: "step.run" },
    );
    return finalManuscript;
  } finally {
    await repo.updateProject(projectId, { status: "ready" });
  }
}

/* ── research memory ───────────────────────────────────────────────── */

export async function digest(projectId: string): Promise<MemoryDigest> {
  const project = await repo.getProject(projectId);
  if (!project) throw new Error(`Project ${projectId} not found`);
  const [notes, papers] = await Promise.all([repo.listNotes(projectId), repo.listPapers(projectId)]);
  const memory = await digestMemory(project.question, notes, papers);
  await repo.saveMemory(projectId, memory);
  await repo.log(projectId, "memory-reindex", `Memory digest updated (${memory.engine})`, {
    primitive: "debounce",
  });
  return memory;
}

/* ── research monitor ──────────────────────────────────────────────── */

const monitorInterval = () => process.env.MONITOR_INTERVAL ?? "1d";

function intervalMs(spec: string): number {
  const m = spec.match(/^(\d+)(s|m|h|d)$/);
  if (!m) return 86_400_000;
  const n = Number(m[1]);
  return n * (m[2] === "s" ? 1_000 : m[2] === "m" ? 60_000 : m[2] === "h" ? 3_600_000 : 86_400_000);
}

/** The monitor is a Pro feature. Free projects and expired plans keep what it found but aren't checked. */
async function monitorAllowed(project: Project | null) {
  return !project?.ownerId || (await getEntitlement(project.ownerId)).limits.monitor;
}

export async function startMonitorState(projectId: string) {
  if (!(await monitorAllowed(await repo.getProject(projectId)))) return null;
  const cur = await repo.getMonitor(projectId);
  const state: MonitorState = {
    active: true,
    interval: monitorInterval(),
    checks: cur?.checks ?? 0,
    lastCheckedAt: cur?.lastCheckedAt ?? null,
    nextCheckAt: new Date(Date.now() + intervalMs(monitorInterval())).toISOString(),
    newPaperIds: cur?.newPaperIds ?? [],
  };
  await repo.saveMonitor(projectId, state);
  await repo.log(
    projectId,
    "research-monitor",
    `Monitor started — checking every ${state.interval}`,
    { primitive: "step.sleep" },
  );
  return state;
}

/** Finished projects of an account whose plan includes the monitor, but that have no schedule running. */
export async function projectsToMonitor(ownerId: string): Promise<string[]> {
  if (!(await getEntitlement(ownerId)).limits.monitor) return [];
  const ready = (await repo.listOwnedProjects(ownerId)).filter((p) => p.status === "ready");
  const monitors = await Promise.all(ready.map((p) => repo.getMonitor(p.id)));
  return ready.filter((_, i) => !monitors[i]?.active).map((p) => p.id);
}

/** `stopped` means there is nothing to check any more, so the schedule should end: the project is gone or the plan doesn't include the monitor. */
export async function monitorCheck(projectId: string): Promise<{ newPapers: Paper[]; stopped?: true }> {
  const project = await repo.getProject(projectId);
  if (!project) return { newPapers: [], stopped: true }; // deleted
  const existing = new Set((await repo.listPapers(projectId)).map((p) => p.id));
  const monitor = await repo.getMonitor(projectId);
  // Asked every time, because plans end. An upgrade starts the schedule again (runtime.ts, startMonitors).
  if (!(await monitorAllowed(project))) {
    if (monitor?.active) await repo.saveMonitor(projectId, { ...monitor, active: false, nextCheckAt: null });
    return { newPapers: [], stopped: true };
  }
  const lastCheckedAt = monitor?.lastCheckedAt ?? new Date(Date.now() - 30 * 86_400_000).toISOString();

  const { papers } = await searchLiterature(project.question, {
    limit: 6,
    fromDate: lastCheckedAt.slice(0, 10),
  });
  const fresh = papers.filter((p) => !existing.has(p.id));

  if (fresh.length) {
    await saveLibrary(projectId, fresh, true);
    const progress = await repo.getProgress(projectId);
    await repo.saveProgress(projectId, { ...progress, total: progress.total + fresh.length });
    for (const p of fresh) {
      try {
        await analyzeOne(project, p.id);
      } catch (e) {
        console.warn(`[monitor] analysis failed for ${p.id}:`, (e as Error).message);
      }
    }
    const after = await repo.getProgress(projectId);
    await repo.saveProgress(projectId, { ...after, analyzed: after.analyzed + fresh.length });
  }

  const state: MonitorState = {
    active: true,
    interval: monitorInterval(),
    checks: (monitor?.checks ?? 0) + 1,
    lastCheckedAt: new Date().toISOString(),
    nextCheckAt: new Date(Date.now() + intervalMs(monitorInterval())).toISOString(),
    newPaperIds: [...new Set([...(monitor?.newPaperIds ?? []), ...fresh.map((p) => p.id)])].slice(-20),
  };
  await repo.saveMonitor(projectId, state);
  await repo.log(
    projectId,
    "research-monitor",
    fresh.length
      ? `Check #${state.checks}: ${fresh.length} new paper(s) found`
      : `Check #${state.checks}: nothing new`,
    { primitive: "step.sleep", level: fresh.length ? "success" : "info" },
  );
  if (fresh.length) await notifyNewPapers(project, fresh.map((p) => p.title));
  return { newPapers: fresh };
}
