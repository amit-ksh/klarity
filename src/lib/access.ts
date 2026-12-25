import "server-only";
import { NextResponse } from "next/server";
import { currentUser, type AuthUser } from "./auth";
import * as repo from "./repo";
import { roleAtLeast, type Project, type ProjectBundle, type ProjectRole } from "./schemas";

export type ProjectAccess = {
  project: Project;
  user: AuthUser;
  userId: string;
  role: ProjectRole;
  /** The account whose plan covers this project: Pro features follow the owner, not the member. */
  billingId: string;
};

type Access =
  | (ProjectAccess & { response?: never })
  | { [K in keyof ProjectAccess]?: never } & { response: NextResponse };

export const displayName = (user: AuthUser) => (user.name || user.email || "Member").slice(0, 80);

/**
 * Resolve the signed-in user and confirm they hold at least `minimum` on the project.
 * People outside the project get 404, so project ids can't be probed.
 */
export async function getProjectAccess(id: string, minimum: ProjectRole): Promise<Access> {
  const user = await currentUser();
  if (!user) {
    return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const project = await repo.getProject(id);
  // Legacy projects without an owner stay hidden from everyone.
  const role: ProjectRole | null = !project?.ownerId
    ? null
    : project.ownerId === user.id
      ? "owner"
      : ((await repo.getMember(id, user.id))?.role ?? null);
  if (!project?.ownerId || !role) {
    return { response: NextResponse.json({ error: "Project not found" }, { status: 404 }) };
  }
  if (!roleAtLeast(role, minimum)) {
    return {
      response: NextResponse.json(
        { error: `This needs ${minimum} access. You have ${role} access.`, code: "role_required" },
        { status: 403 },
      ),
    };
  }
  return { project, user, userId: user.id, role, billingId: project.ownerId };
}

/**
 * Tailor the workspace bundle to the person reading it. Share tokens grant access on
 * their own, so anyone but the owner could use one to raise their role.
 */
export function bundleFor(bundle: ProjectBundle, access: ProjectAccess): ProjectBundle {
  const owner = access.role === "owner";
  return {
    ...bundle,
    viewer: { userId: access.userId, role: access.role },
    shareLinks: owner ? bundle.shareLinks : [],
    members: bundle.members.map((m) => (owner ? m : { ...m, email: null })),
  };
}
