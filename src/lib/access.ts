import "server-only";
import { NextResponse } from "next/server";
import { currentUserId } from "./auth";
import * as repo from "./repo";
import type { Project } from "./schemas";

type Access =
  | { project: Project; userId: string; response?: never }
  | { response: NextResponse; project?: never; userId?: never };

/** Resolve the signed-in user and confirm they own the project. */
export async function getOwnedProject(id: string): Promise<Access> {
  const userId = await currentUserId();
  if (!userId) {
    return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const project = await repo.getProject(id);
  if (!project || project.ownerId !== userId) {
    return { response: NextResponse.json({ error: "Project not found" }, { status: 404 }) };
  }
  return { project, userId };
}
