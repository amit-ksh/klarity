import "server-only";
import { inngest } from "@/inngest/client";
import { EV } from "@/inngest/events";
import { changingLibrary, refundEmptyStart } from "./limits";
import * as repo from "./repo";
import * as pipe from "./pipeline";
import type { ReviewVariant } from "./pipeline";
import type { Paper } from "./schemas";

export type RuntimeMode = "inline" | "inngest";

/**
 * Inngest is used when a Dev Server or an event key is configured.
 * `KLARITY_RUNTIME=inline` forces the in-process runner (used by the E2E test
 * and by anyone who just wants to open the app without extra services).
 */
export function runtimeMode(): RuntimeMode {
  if (process.env.KLARITY_RUNTIME === "inline") return "inline";
  if (process.env.KLARITY_RUNTIME === "inngest") return "inngest";
  return process.env.INNGEST_DEV || process.env.INNGEST_EVENT_KEY ? "inngest" : "inline";
}

async function fail(projectId: string, message: string) {
  await refundEmptyStart(projectId);
  await repo.updateProject(projectId, { status: "failed", error: message });
  await repo.log(projectId, "pipeline", message, { level: "error" });
}

/**
 * Kick off the pipeline. In Inngest mode the event is sent and the function
 * runs durably. If the send fails (e.g. INNGEST_DEV=1 but no Dev Server), we
 * fall back to the inline runner so the app still works.
 */
export async function startProject(projectId: string): Promise<RuntimeMode> {
  if (runtimeMode() === "inngest") {
    try {
      await inngest.send({ name: EV.projectCreated, data: { projectId } });
      return "inngest";
    } catch (e) {
      console.warn("[runtime] Inngest send failed, falling back to inline:", (e as Error).message);
      await repo.updateProject(projectId, { runtime: "inline" });
    }
  }
  void runInlinePipeline(projectId);
  return "inline";
}

/** Inline equivalent of research-pipeline: validate → discover → save → fan-out. */
async function runInlinePipeline(projectId: string) {
  try {
    const project = await pipe.validateProject(projectId);
    await repo.updateProject(projectId, { status: "discovering" });
    await repo.log(projectId, "validate-project", "Question validated", { primitive: "step.run" });

    let papers: Awaited<ReturnType<typeof pipe.discover>>;
    try {
      papers = await pipe.discover(project);
    } catch (e) {
      if (e instanceof pipe.SourceRateLimited) {
        await fail(projectId, `${e.message}. Try again shortly.`);
        return;
      }
      throw e;
    }
    if (!papers.length) {
      await fail(projectId, new pipe.EmptyDiscoveryError().message);
      return;
    }

    await pipe.saveLibrary(projectId, papers);
    await pipe.initProgress(projectId, papers.length);
    await repo.updateProject(projectId, { status: "analyzing" });
    await repo.log(
      projectId,
      "discover-literature",
      `Found ${papers.length} papers; pinned the 3 most cited`,
      { primitive: "step.run" },
    );
    await repo.log(
      projectId,
      "fan-out-analysis",
      `Dispatched ${papers.length} reviewers (concurrency 3, priority pinned)`,
      { primitive: "step.sendEvent" },
    );

    await pipe.analyzeAll(project, papers);

    await repo.log(
      projectId,
      "await-library-approval",
      "Library ready — approve to synthesise",
      { primitive: "step.waitForEvent" },
    );
    await repo.updateProject(projectId, { status: "awaiting-approval" });
  } catch (e) {
    await fail(projectId, (e as Error).message);
  }
}

/** Approve the library and run synthesis (graph → gaps → review → monitor). */
export async function approveProject(projectId: string): Promise<RuntimeMode> {
  const project = await repo.getProject(projectId);
  if (!project) throw new Error(`Project ${projectId} not found`);

  if (runtimeMode() === "inngest" && project.runtime === "inngest") {
    try {
      await inngest.send({ name: EV.libraryApproved, data: { projectId } });
      return "inngest";
    } catch (e) {
      console.warn("[runtime] Inngest send failed, falling back to inline:", (e as Error).message);
      await repo.updateProject(projectId, { runtime: "inline" });
    }
  }

  await repo.updateProject(projectId, { status: "synthesizing" });
  await repo.log(projectId, "library-approval", "Library approved — synthesising", {
    primitive: "step.waitForEvent",
  });
  void runInlineSynthesis(projectId, pipe.pickVariant(projectId));
  return "inline";
}

async function runInlineSynthesis(projectId: string, variant: ReviewVariant) {
  try {
    await repo.updateProject(projectId, { status: "writing" });
    await pipe.buildGraphStep(projectId);
    await pipe.findGapsStep(projectId);
    const review = await pipe.writeReviewStep(projectId, variant);
    await pipe.finalizeProject(projectId, review);
  } catch (e) {
    await fail(projectId, (e as Error).message);
  }
}

/** Notes changed: Inngest debounces; inline digests immediately. */
export async function notesUpdated(projectId: string): Promise<RuntimeMode> {
  if (runtimeMode() === "inngest") {
    try {
      await inngest.send({ name: EV.notesUpdated, data: { projectId } });
      return "inngest";
    } catch (e) {
      console.warn("[runtime] Inngest send failed, falling back to inline:", (e as Error).message);
    }
  }
  void pipe.digest(projectId).catch((e) => fail(projectId, (e as Error).message));
  return "inline";
}

/** A researcher rated the review: score the selected experiment variant when possible. */
export async function reviewRated(
  projectId: string,
  rating: "helpful" | "not-helpful",
): Promise<RuntimeMode> {
  if (runtimeMode() !== "inngest") return "inline";
  try {
    await inngest.send({ name: EV.reviewRated, data: { projectId, rating } });
    return "inngest";
  } catch (e) {
    console.warn("[runtime] Inngest send failed for rating:", (e as Error).message);
    return "inline";
  }
}

/** Re-run one paper's analysis; `fresh` skips the cached result. */
export async function reanalyzePaper(
  projectId: string,
  paperId: string,
  fresh = false,
): Promise<RuntimeMode> {
  if (runtimeMode() === "inngest") {
    try {
      await inngest.send({ name: EV.paperReanalyze, data: { projectId, paperId, fresh } });
      return "inngest";
    } catch (e) {
      console.warn("[runtime] Inngest send failed, falling back to inline:", (e as Error).message);
    }
  }
  // The earlier analysis is still in place, so a failed re-run must not fail the project.
  void pipe.reanalyzeOne(projectId, paperId, fresh).catch((e) =>
    repo.log(projectId, "reanalyze-paper", `Re-analysis failed for ${paperId}: ${(e as Error).message}`, {
      level: "error",
    }),
  );
  return "inline";
}

/** Draft the full manuscript from the review, graph, gaps, memory and dataset. */
export async function writePaper(projectId: string): Promise<RuntimeMode> {
  if (runtimeMode() === "inngest") {
    try {
      await inngest.send({ name: EV.manuscriptWrite, data: { projectId } });
      return "inngest";
    } catch (e) {
      console.warn("[runtime] Inngest send failed, falling back to inline:", (e as Error).message);
    }
  }
  void pipe
    .writeManuscriptStep(projectId)
    .catch((e) => fail(projectId, (e as Error).message));
  return "inline";
}

/**
 * Add researcher-selected papers from Explore to the library and analyse them.
 * Inngest mode fans out the same `research/paper.analyze` events as discovery.
 */
export async function ingestPapers(
  projectId: string,
  papers: Paper[],
): Promise<{ added: Paper[]; skipped: number; overLimit: number; runtime: RuntimeMode }> {
  const project = await repo.getProject(projectId);
  if (!project) throw new Error(`Project ${projectId} not found`);
  const { added, skipped, overLimit } = await changingLibrary(project, (room) =>
    pipe.addToLibrary(projectId, papers, room),
  );
  if (!added.length) return { added, skipped, overLimit, runtime: runtimeMode() };

  if (runtimeMode() === "inngest" && project.runtime === "inngest") {
    try {
      for (const paper of added) {
        await inngest.send({ name: EV.paperAnalyze, data: { projectId, paperId: paper.id } });
      }
      return { added, skipped, overLimit, runtime: "inngest" };
    } catch (e) {
      console.warn("[runtime] Inngest send failed for explore ingest, falling back to inline:", (e as Error).message);
    }
  }
  void pipe.analyzeAll(project, added).catch((e) => {
    console.warn("[runtime] explore analysis failed:", (e as Error).message);
  });
  return { added, skipped, overLimit, runtime: "inline" };
}

/**
 * An account may have just upgraded: start the daily checks its plan now includes. Does
 * nothing for projects that are already checked. Without Inngest there is no schedule.
 */
export async function startMonitors(ownerId: string): Promise<void> {
  if (runtimeMode() !== "inngest") return;
  const ids = await pipe.projectsToMonitor(ownerId);
  if (ids.length) await inngest.send(ids.map((projectId) => ({ name: EV.monitorStart, data: { projectId } })));
}

/** Force a monitor check now (inline) or ask Inngest to run one. */
export async function checkMonitor(projectId: string): Promise<RuntimeMode> {
  if (runtimeMode() === "inngest") {
    try {
      await inngest.send({ name: EV.monitorCheck, data: { projectId } });
      return "inngest";
    } catch (e) {
      console.warn("[runtime] Inngest send failed, falling back to inline:", (e as Error).message);
    }
  }
  await pipe.monitorCheck(projectId);
  return "inline";
}

/** Fire-and-forget cancellation signal; deletion already removed the data. */
export async function projectDeleted(projectId: string): Promise<void> {
  if (runtimeMode() !== "inngest") return;
  try {
    await inngest.send({ name: EV.projectDeleted, data: { projectId } });
  } catch {
    /* nothing to cancel in inline mode */
  }
}
