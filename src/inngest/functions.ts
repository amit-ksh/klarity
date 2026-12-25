import { experiment, group, NonRetriableError, RetryAfterError } from "inngest";
import { inngest } from "./client";
import { EV } from "./events";
import { refundEmptyStart } from "@/lib/limits";
import * as repo from "@/lib/repo";
import { digestRecipients, sendDigest } from "@/lib/notifications";
import * as pipe from "@/lib/pipeline";
import type { ReviewVariant } from "@/lib/pipeline";

/**
 * The research workflow — one Inngest primitive per product need
 * (see docs/ARCHITECTURE.md §4 for the mapping and the reasoning).
 */

/* 1 · pipeline: durable steps, fail fast, throttled, cancellable ───── */

export const researchPipeline = inngest.createFunction(
  {
    id: "research-pipeline",
    triggers: { event: EV.projectCreated },
    throttle: { limit: 5, period: "1m" }, // respect OpenAlex / arXiv rate limits
    cancelOn: [{ event: EV.projectDeleted, if: "async.data.projectId == event.data.projectId" }],
    onFailure: async ({ event, error }) => {
      const projectId = event.data.event.data.projectId as string;
      await repo.log(projectId, "research-pipeline", `Pipeline failed: ${error.message}`, {
        level: "error",
      });
      await repo.updateProject(projectId, { status: "failed", error: error.message });
      await refundEmptyStart(projectId);
    },
  },
  async ({ event, step, runId }) => {
    const projectId = event.data.projectId as string;

    // fail fast — don't burn retries on a missing project
    const project = await step.run("validate-project", async () => {
      const p = await pipe.validateProject(projectId);
      await repo.updateProject(projectId, { status: "discovering" });
      await repo.log(projectId, "validate-project", "Question validated", { primitive: "step.run" });
      return p;
    });

    // OpenAlex → arXiv; RetryAfterError on 429 so Inngest backs off politely
    const papers = await step.run("discover-literature", async () => {
      try {
        const found = await pipe.discover(project);
        if (!found.length) throw new NonRetriableError(new pipe.EmptyDiscoveryError().message);
        return found;
      } catch (e) {
        if (e instanceof pipe.SourceRateLimited)
          throw new RetryAfterError(e.message, e.retryAfterSec);
        throw e;
      }
    });

    await step.run("save-library", async () => {
      await pipe.saveLibrary(projectId, papers);
      await pipe.initProgress(projectId, papers.length);
      await repo.updateProject(projectId, { status: "analyzing" });
      await repo.log(
        projectId,
        "save-library",
        `Saved ${papers.length} papers; pinned the 3 most cited`,
        { primitive: "step.run" },
      );
      return papers.length;
    });

    // fan-out: one reviewer event per paper
    await step.sendEvent(
      "fan-out-analysis",
      papers.map((p) => ({
        name: EV.paperAnalyze,
        data: { projectId, paperId: p.id, pinned: p.pinned },
      })),
    );
    await step.run("log-fan-out", () =>
      repo.log(
        projectId,
        "fan-out-analysis",
        `Dispatched ${papers.length} reviewers (concurrency 3, priority pinned)`,
        { primitive: "step.sendEvent" },
      ),
    );

    // human in the loop: the researcher curates the library (auto-approve on timeout)
    const approval = await step.waitForEvent("await-library-approval", {
      event: EV.libraryApproved,
      match: "data.projectId",
      timeout: "2h",
    });
    await step.run("mark-approved", async () => {
      await repo.updateProject(projectId, { status: "synthesizing" });
      await repo.log(
        projectId,
        "await-library-approval",
        approval ? "Library approved by the researcher" : "Approval timed out — auto-approved",
        { primitive: "step.waitForEvent" },
      );
    });

    // synthesis is its own function, re-runnable on its own (e.g. after monitor finds papers)
    const exp = await group.experiment("review-style", {
      variants: {
        thematic: () =>
          step.invoke("synthesize-thematic", {
            function: synthesizeEvidence,
            data: { projectId, variant: "thematic" as ReviewVariant, runId },
          }),
        debate: () =>
          step.invoke("synthesize-debate", {
            function: synthesizeEvidence,
            data: { projectId, variant: "debate" as ReviewVariant, runId },
          }),
      },
      select: experiment.weighted({ thematic: 50, debate: 50 }),
    });

    // persist the run id so the researcher's later 👍/👎 can be scored against it
    // (it is written with the review inside synthesize-evidence)

    // attach the coverage score to the experiment (run-scoped, at body level).
    // Scoring is experimental — never let a scoring outage fail the product loop.
    try {
      await inngest.score.experiment({
        name: "citation-coverage",
        value: exp.result.coverage,
        experiment: exp.experimentRef,
      });
    } catch (e) {
      await step.run("log-score-unavailable", () =>
        repo.log(
          projectId,
          "review-style",
          `Score write unavailable: ${(e as Error).message}`,
          { primitive: "step.score", level: "warn" },
        ),
      );
    }

    // the night-watchman
    await step.sendEvent("start-monitor", { name: EV.monitorStart, data: { projectId } });

    return { variant: exp.variant, coverage: exp.result.coverage };
  },
);

/* 2 · synthesis: graph → gaps → review, each its own durable step ──── */

export const synthesizeEvidence = inngest.createFunction(
  {
    id: "synthesize-evidence",
    triggers: { event: EV.evidenceSynthesize },
    onFailure: async ({ event, error }) => {
      const original = event.data.event as { data?: { projectId?: string } };
      const projectId = original.data?.projectId;
      if (!projectId) return;
      await repo.log(projectId, "synthesize-evidence", `Synthesis failed: ${error.message}`, {
        level: "error",
      });
      await repo.updateProject(projectId, {
        status: "failed",
        error: `Synthesis failed: ${error.message}`,
      });
    },
  },
  async ({ event, step }) => {
    const { projectId, variant, runId } = event.data as {
      projectId: string;
      variant: ReviewVariant;
      runId?: string;
    };
    await step.run("log-invocation", () =>
      repo.log(projectId, "synthesize-evidence", "Synthesis invoked by the pipeline", {
        primitive: "step.invoke",
      }),
    );
    await step.run("evidence-graph", () => pipe.buildGraphStep(projectId));
    await step.run("gap-finder", () => pipe.findGapsStep(projectId));
    // Two durable steps: the draft LLM call and the citation check each get
    // their own 60s request budget instead of sharing one.
    const draft = await step.run("write-review-draft", () =>
      pipe.writeReviewDraftStep(projectId, variant),
    );
    const review = await step.run("write-review", () =>
      pipe.finalizeReviewStep(projectId, variant, runId ?? null, draft),
    );
    await step.run("finalize", () => pipe.finalizeProject(projectId, review));
    return { coverage: review.coverage, variant: review.variant };
  },
);

/* 3 · per-paper reviewer: concurrency-keyed, prioritised ───────────── */

export const analyzePaperFn = inngest.createFunction(
  {
    id: "analyze-paper",
    triggers: { event: EV.paperAnalyze },
    // one project can't starve the LLM capacity of others
    concurrency: { limit: 3, key: "event.data.projectId" },
    // most-cited papers first, so the UI fills with what matters
    priority: { run: "event.data.pinned ? 120 : 0" },
    // Never let one paper stall the whole library: record the failure and
    // advance the ledger so the project can still reach the approval gate.
    onFailure: async ({ event, error }) => {
      const original = event.data.event as {
        data?: { projectId?: string; paperId?: string };
      };
      const projectId = original.data?.projectId;
      const paperId = original.data?.paperId;
      if (!projectId || !paperId) return;
      await repo.log(
        projectId,
        "analyze-paper",
        `Analysis failed for ${paperId}: ${error.message}`,
        { primitive: "onFailure", level: "error" },
      );
      await inngest.send({
        name: EV.paperAnalyzed,
        data: { projectId, paperId },
      });
    },
  },
  async ({ event, step }) => {
    const { projectId, paperId } = event.data as { projectId: string; paperId: string };
    const result = await step.run("summarise", async () => {
      const project = await pipe.validateProject(projectId);
      const insight = await pipe.analyzeOne(project, paperId);
      await repo.log(projectId, "analyze-paper", `Analysed ${paperId} (${pipe.analysisLabel(insight)})`, {
        primitive: "step.run",
      });
      return { engine: insight.engine };
    });
    await step.sendEvent("paper-analyzed", {
      name: EV.paperAnalyzed,
      data: { projectId, paperId },
    });
    return result;
  },
);

/* 3b · re-analysis: new full text, or a fresh run on request ─────── */

export const reanalyzePaperFn = inngest.createFunction(
  {
    id: "reanalyze-paper",
    triggers: { event: EV.paperReanalyze },
    concurrency: { limit: 2, key: "event.data.projectId" },
  },
  async ({ event, step }) => {
    const { projectId, paperId, fresh } = event.data as {
      projectId: string;
      paperId: string;
      fresh?: boolean;
    };
    return step.run("reanalyze", () => pipe.reanalyzeOne(projectId, paperId, fresh));
  },
);

/* 3c · full manuscript draft ──────────────────────────────────────── */

export const manuscriptWriter = inngest.createFunction(
  {
    id: "manuscript-writer",
    triggers: { event: EV.manuscriptWrite },
    concurrency: { limit: 2, key: "event.data.projectId" },
    onFailure: async ({ event, error }) => {
      const projectId = event.data.event.data.projectId as string;
      await repo.log(projectId, "write-manuscript", `Manuscript failed: ${error.message}`, {
        level: "error",
      });
      await repo.updateProject(projectId, {
        status: "ready",
        error: `Manuscript draft failed: ${error.message}`,
      });
    },
  },
  async ({ event, step }) => {
    const projectId = event.data.projectId as string;
    return step.run("write-manuscript", () => pipe.writeManuscriptStep(projectId));
  },
);

/* 4 · batch clerk: one progress write per batch, not per paper ─────── */

export const evidenceLedger = inngest.createFunction(
  {
    id: "evidence-ledger",
    triggers: { event: EV.paperAnalyzed },
    // batchEvents can't be combined with priority / cancelOn / debounce — hence its own fn
    // 5 is the maximum batch size on the Inngest Cloud plan.
    batchEvents: { maxSize: 5, timeout: "5s", key: "event.data.projectId" },
  },
  async ({ events, step }) => {
    const projectId = (events[0]?.data as { projectId?: string })?.projectId;
    if (!projectId) return { skipped: true };
    return step.run("tally", async () => {
      const progress = await pipe.tallyAnalyses(projectId, events.length);
      await repo.log(
        projectId,
        "evidence-ledger",
        `Progress ${progress.analyzed}/${progress.total} (batch of ${events.length})`,
        { primitive: "batchEvents" },
      );
      if (progress.analyzed >= progress.total) {
        await repo.log(
          projectId,
          "await-library-approval",
          "Library ready — approve to synthesise",
          { primitive: "step.waitForEvent" },
        );
        await repo.updateProject(projectId, { status: "awaiting-approval" });
      }
      return progress;
    });
  },
);

/* 5 · night-watchman: sleeps, wakes, searches, stops when deleted ──── */

export const researchMonitor = inngest.createFunction(
  {
    id: "research-monitor",
    triggers: { event: EV.monitorStart },
    // One schedule per project, however often the review is run again or the plan changes.
    singleton: { key: "event.data.projectId", mode: "skip" },
    cancelOn: [{ event: EV.projectDeleted, if: "async.data.projectId == event.data.projectId" }],
  },
  async ({ event, step }) => {
    const projectId = event.data.projectId as string;
    // The id is new, so that schedules from before plans were checked here look at the plan again.
    const state = await step.run("start-monitor-state", () => pipe.startMonitorState(projectId));
    if (!state) return;
    for (let i = 0; i < 365; i++) {
      await step.sleep(`wait-${i}`, process.env.MONITOR_INTERVAL ?? "1d");
      try {
        const { stopped } = await step.run(`check-${i}`, () => pipe.monitorCheck(projectId));
        if (stopped) return;
      } catch (e) {
        // Out of retries, for example while a source is down. Tomorrow's check covers these days too.
        console.warn(`[monitor] check failed for ${projectId}:`, (e as Error).message);
      }
    }
  },
);

/* 6 · on-demand monitor check (the "Check now" button) ─────────────── */

export const monitorCheckFn = inngest.createFunction(
  { id: "monitor-check", triggers: { event: EV.monitorCheck } },
  async ({ event, step }) => {
    const projectId = event.data.projectId as string;
    return step.run("check", () => pipe.monitorCheck(projectId));
  },
);

/* 7 · research memory: debounce a burst of note edits into one digest ─ */

export const memoryReindex = inngest.createFunction(
  {
    id: "memory-reindex",
    triggers: { event: EV.notesUpdated },
    debounce: { period: "5s", key: "event.data.projectId" },
  },
  async ({ event, step }) => {
    const projectId = event.data.projectId as string;
    return step.run("digest", () => pipe.digest(projectId));
  },
);

/* 8 · researcher rating: score the review-style experiment after the fact ─ */

export const reviewRatedFn = inngest.createFunction(
  { id: "review-rated", triggers: { event: EV.reviewRated } },
  async ({ event, step }) => {
    const { projectId, rating } = event.data as {
      projectId: string;
      rating: "helpful" | "not-helpful";
    };
    return step.run("score-rating", async () => {
      const review = await repo.getReview(projectId);
      if (!review?.experimentRunId) {
        await repo.log(projectId, "review-rating", "Rating stored; no experiment run to score", {
          primitive: "step.score",
          level: "warn",
        });
        return { scored: false, reason: "no-run" };
      }
      try {
        await inngest.score({
          runId: review.experimentRunId,
          name: "review-rating",
          value: rating === "helpful" ? 1 : 0,
        });
        await repo.log(
          projectId,
          "review-rating",
          `Rating ${rating} scored against run ${review.experimentRunId}`,
          { primitive: "step.score", level: "success" },
        );
        return { scored: true };
      } catch (e) {
        await repo.log(
          projectId,
          "review-rating",
          `Score write unavailable: ${(e as Error).message}`,
          { primitive: "step.score", level: "warn" },
        );
        return { scored: false, reason: "error" };
      }
    });
  },
);

/* 9 · weekly digest: an event per person, because one run can't hold thousands of steps ─ */

export const weeklyDigest = inngest.createFunction(
  { id: "weekly-digest", triggers: { cron: "0 8 * * 1" } },
  async ({ step }) => {
    const people = await step.run("recipients", digestRecipients);
    for (let i = 0; i < people.length; i += 500) {
      await step.sendEvent(
        `fan-out-${i / 500}`,
        people.slice(i, i + 500).map((userId) => ({ name: EV.digestPerson, data: { userId } })),
      );
    }
    return { people: people.length };
  },
);

/** One durable step, so a retry never emails anyone twice. */
export const personDigest = inngest.createFunction(
  { id: "person-digest", triggers: { event: EV.digestPerson }, concurrency: { limit: 5 } },
  async ({ event, step }) => step.run("send", () => sendDigest(event.data.userId as string)),
);

export const functions = [
  researchPipeline,
  synthesizeEvidence,
  analyzePaperFn,
  reanalyzePaperFn,
  manuscriptWriter,
  evidenceLedger,
  researchMonitor,
  monitorCheckFn,
  memoryReindex,
  reviewRatedFn,
  weeklyDigest,
  personDigest,
];
