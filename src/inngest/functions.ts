import { inngest } from "./client";

/**
 * Workflow functions are implemented in milestones M2–M4 (docs/PLAN.md).
 * Planned: researchPipeline, analyzePaper, evidenceLedger, synthesizeEvidence,
 * researchMonitor, memoryReindex — together covering all 12 Inngest primitives.
 */
export const ping = inngest.createFunction(
  { id: "ping", triggers: { event: "app/ping" } },
  async ({ step }) => step.run("pong", () => ({ pong: new Date().toISOString() })),
);

export const functions = [ping];
