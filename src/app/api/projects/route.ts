import { NextResponse, type NextRequest } from "next/server";
import { CreateProjectInput, ProjectSchema } from "@/lib/schemas";
import * as repo from "@/lib/repo";
import { assertProjectQuota, QuotaExceededError } from "@/lib/limits";
import { getEntitlement } from "@/lib/billing";
import { runtimeMode, startProject } from "@/lib/runtime";
import { guard } from "@/lib/security";
import { currentUserId } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ projects: await repo.listAccessibleProjects(userId) });
}

export async function POST(req: NextRequest) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const blocked = guard(req, "projects:create", 10);
  if (blocked) return blocked;

  const entitlement = await getEntitlement(userId);
  if (entitlement.plan === "free") {
    const existing = await repo.listOwnedProjects(userId);
    if (existing.length >= (entitlement.limits.maxProjects ?? 1)) {
      return NextResponse.json(
        {
          error: "Free includes one research project. Upgrade to Pro for unlimited projects.",
          code: "upgrade_required",
        },
        { status: 402 },
      );
    }
  }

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

  try {
    await assertProjectQuota(userId);
  } catch (e) {
    if (e instanceof QuotaExceededError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    throw e;
  }

  await repo.createProject(project);
  await repo.log(project.id, "api", "Project created");
  await startProject(project.id);

  const fresh = (await repo.getProject(project.id)) ?? project;
  return NextResponse.json({ project: fresh }, { status: 201 });
}
