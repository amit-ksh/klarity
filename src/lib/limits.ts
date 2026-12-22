import "server-only";
import * as repo from "./repo";

/**
 * Cheap cost protection for the anonymous demo workspace: cap how many
 * pipelines can be started per day and how many can run at once. Both limits
 * are read from env and can be raised for a demo.
 */
export class QuotaExceededError extends Error {
  constructor(
    message: string,
    public readonly status = 429,
  ) {
    super(message);
    this.name = "QuotaExceededError";
  }
}

const today = () => new Date().toISOString().slice(0, 10);

const num = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

export const projectLimits = () => ({
  maxProjectsPerDay: num(process.env.MAX_PROJECTS_PER_DAY, 25),
  maxActiveProjects: num(process.env.MAX_ACTIVE_PROJECTS, 5),
});

export async function assertProjectQuota(ownerId: string) {
  const { maxProjectsPerDay, maxActiveProjects } = projectLimits();
  if (maxProjectsPerDay === 0 && maxActiveProjects === 0) return;

  const projects = await repo.listOwnedProjects(ownerId);

  if (maxProjectsPerDay > 0) {
    const createdToday = projects.filter((p) => p.createdAt.slice(0, 10) === today()).length;
    if (createdToday >= maxProjectsPerDay) {
      throw new QuotaExceededError(
        `Daily project limit reached (${maxProjectsPerDay}). Raise MAX_PROJECTS_PER_DAY or try again tomorrow.`,
      );
    }
  }

  if (maxActiveProjects > 0) {
    const active = projects.filter((p) => !["ready", "failed"].includes(p.status)).length;
    if (active >= maxActiveProjects) {
      throw new QuotaExceededError(
        `Too many active projects (${maxActiveProjects}). Wait for one to finish or delete it.`,
      );
    }
  }
}
