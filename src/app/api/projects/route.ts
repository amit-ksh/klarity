import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { CreateProjectInput, ProjectSchema } from "@/lib/schemas";
import * as repo from "@/lib/repo";
import { createWithinLimits, QuotaExceededError } from "@/lib/limits";
import { runtimeMode, startProject } from "@/lib/runtime";
import { guard } from "@/lib/security";
import { currentUser, currentUserId } from "@/lib/auth";
import { carryOverUse } from "@/lib/account";

export const dynamic = "force-dynamic";

export async function GET() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ projects: await repo.listAccessibleProjects(userId) });
}

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = user.id;
  const blocked = guard(req, "projects:create", 10);
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }

  const parsed = CreateProjectInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid project",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 },
    );
  }

  const at = new Date().toISOString();
  const project = ProjectSchema.parse({
    id: repo.uid("p_"),
    ownerId: userId,
    title: parsed.data.title,
    question: parsed.data.question,
    status: "queued",
    createdAt: at,
    updatedAt: at,
    runtime: runtimeMode(),
  });

  await carryOverUse(user);
  try {
    await createWithinLimits({ ...project, ownerId: userId });
  } catch (e) {
    if (e instanceof QuotaExceededError) {
      return NextResponse.json(
        { error: e.message, ...(e.code ? { code: e.code } : {}) },
        { status: e.status, headers: e.retryAfter ? { "Retry-After": String(e.retryAfter) } : undefined },
      );
    }
    throw e;
  }
  await repo.log(project.id, "api", "Project created");
  await audit("project.created", { accountId: userId, actorId: userId, projectId: project.id });
  await startProject(project.id);

  const fresh = (await repo.getProject(project.id)) ?? project;
  return NextResponse.json({ project: fresh }, { status: 201 });
}
