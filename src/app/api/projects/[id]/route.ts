import { NextResponse, type NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { z } from "zod";
import { CITATION_STYLES } from "@/lib/citation-style";
import { bundleFor, getProjectAccess } from "@/lib/access";
import * as repo from "@/lib/repo";
import { projectDeleted } from "@/lib/runtime";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

const UpdateProjectInput = z.object({
  title: z.string().trim().min(3).max(120).optional(),
  question: z.string().trim().min(12).max(600).optional(),
  citationStyle: z.enum(CITATION_STYLES).nullable().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "projects:update", 30);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = UpdateProjectInput.safeParse(body);
  if (!parsed.success || Object.values(parsed.data).every((v) => v === undefined)) {
    return NextResponse.json({ error: "Provide a new title, research question or citation style" }, { status: 400 });
  }
  const project = await repo.updateProject(id, parsed.data);
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  return NextResponse.json({ project });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;
  const bundle = await repo.getBundle(id);
  if (!bundle) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  return NextResponse.json(bundleFor(bundle, access));
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "projects:delete", 10);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "owner");
  if (access.response) return access.response;
  await repo.deleteProject(id);
  await projectDeleted(id);
  await audit("project.deleted", { accountId: access.billingId, actorId: access.userId, projectId: id });
  return NextResponse.json({ ok: true, id });
}
