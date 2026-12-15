import { NextResponse, type NextRequest } from "next/server";
import { CreateProjectInput, ProjectSchema } from "@/lib/schemas";
import * as repo from "@/lib/repo";
import { assertProjectQuota, QuotaExceededError } from "@/lib/limits";
import { runtimeMode, startProject } from "@/lib/runtime";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ projects: await repo.listProjects() });
}

export async function POST(req: NextRequest) {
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
    title: parsed.data.title,
    question: parsed.data.question,
    status: "queued",
    createdAt: at,
    updatedAt: at,
    runtime: runtimeMode(),
  });

  try {
    await assertProjectQuota();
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
