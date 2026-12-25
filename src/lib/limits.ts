import "server-only";
import { FREE_LIMITS, getEntitlement } from "./billing";
import * as repo from "./repo";
import type { Plan, Project } from "./schemas";
import { giveBack, oneAtATime, periodEnd, use, used } from "./usage";

/** A project can't be started now. `code` tells the browser what to offer. */
export class QuotaExceededError extends Error {
  constructor(
    message: string,
    public readonly status = 429,
    public readonly code?: "upgrade_required",
    /** Seconds until it makes sense to try again. */
    public readonly retryAfter?: number,
  ) {
    super(message);
    this.name = "QuotaExceededError";
  }
}

const num = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value !== "" && Number.isFinite(n) && n >= 0 ? n : fallback;
};

/** Read from the environment, so they can be raised without a code change. 0 means no limit. */
export const projectLimits = () => ({
  maxProjectsPerDay: num(process.env.MAX_PROJECTS_PER_DAY, 25),
  maxActiveProjects: num(process.env.MAX_ACTIVE_PROJECTS, 5),
  /** Free has one project at a time. This is how many may be started, deleted ones included. */
  freeProjectsPerMonth: num(process.env.FREE_PROJECTS_PER_MONTH, 3),
});

/** How many more papers the plan of the project's owner allows. Infinity on Pro. */
export async function paperRoom(project: Project): Promise<number> {
  const max = project.ownerId ? (await getEntitlement(project.ownerId)).limits.maxPapers : null;
  return max === null ? Infinity : Math.max(0, max - (await repo.countPapers(project.id)));
}

/** Change a library while nobody else does, so that two imports can't share the last free places. */
export async function changingLibrary<T>(project: Project, fn: (room: number) => Promise<T>): Promise<T> {
  const done = await oneAtATime(`library-${project.id}`, "add", async () => ({ value: await fn(await paperRoom(project)) }), 8_000);
  if (!done) throw new QuotaExceededError("Papers are being added to this project already. Try again in a moment.", 429, undefined, 5);
  return done.value;
}

export const LIBRARY_FULL = `Free libraries hold ${FREE_LIMITS.maxPapers} papers, and this one is full. Upgrade to Pro for unlimited papers.`;

const seconds = (until: Date) => Math.max(1, Math.ceil((until.getTime() - Date.now()) / 1000));
const STARTS = "project-starts";

/**
 * Save a new project if the plan and the limits allow it. Starting one pays for a dozen
 * AI analyses, so starts are counted in the usage record: deleting the project afterwards
 * changes nothing. The lock keeps parallel requests from all seeing a free slot.
 */
export async function createWithinLimits(project: Project & { ownerId: string }) {
  const { ownerId } = project;
  const done = await oneAtATime(ownerId, "create-project", async () => {
    const { maxProjectsPerDay, maxActiveProjects, freeProjectsPerMonth } = projectLimits();
    const [{ plan, limits }, existing] = await Promise.all([
      getEntitlement(ownerId),
      repo.listOwnedProjects(ownerId, { consistent: true }),
    ]);
    if (limits.maxProjects !== null && existing.length >= limits.maxProjects) {
      throw new QuotaExceededError(
        "Free includes one research project. Upgrade to Pro for unlimited projects.",
        402,
        "upgrade_required",
      );
    }
    if (maxActiveProjects > 0) {
      const active = existing.filter((p) => !["ready", "failed"].includes(p.status)).length;
      if (active >= maxActiveProjects) {
        throw new QuotaExceededError(
          `Too many active projects (${maxActiveProjects}). Wait for one to finish or delete it.`,
        );
      }
    }
    if (maxProjectsPerDay > 0 && !(await use(ownerId, STARTS, "day", maxProjectsPerDay))) {
      throw new QuotaExceededError(
        `Daily project limit reached (${maxProjectsPerDay}). Try again tomorrow.`,
        429,
        undefined,
        seconds(periodEnd("day")),
      );
    }
    if (plan === "free" && freeProjectsPerMonth > 0 && !(await use(ownerId, STARTS, "month", freeProjectsPerMonth))) {
      const end = periodEnd("month");
      const day = end.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
      throw new QuotaExceededError(
        `Free includes ${freeProjectsPerMonth} new projects a month, deleted ones included. You can start another on ${day}, or upgrade to Pro.`,
        402,
        "upgrade_required",
        seconds(end),
      );
    }
    await repo.createProject(project);
    return true;
  });
  if (!done) throw new QuotaExceededError("Another project is being created. Try again in a moment.", 429, undefined, 2);
}

/** Projects started this month, against the Free limit. Other plans have none. */
export async function startsUsage(accountId: string, plan: Plan) {
  const limit = plan === "free" ? projectLimits().freeProjectsPerMonth || null : null;
  return { used: limit === null ? 0 : await used(accountId, STARTS, "month"), limit };
}

/**
 * A search that found nothing cost no AI, so it doesn't use up one of the month's projects.
 * The daily limit still counts it.
 */
export async function refundEmptyStart(projectId: string) {
  const project = await repo.getProject(projectId);
  if (!project?.ownerId || (await repo.listPapers(projectId)).length) return;
  if (!(await repo.markOnce(projectId, "START-REFUNDED"))) return;
  await giveBack(project.ownerId, STARTS, "month", 1, new Date(project.createdAt));
}
