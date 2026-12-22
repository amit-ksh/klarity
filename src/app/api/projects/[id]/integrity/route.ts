import { NextResponse, type NextRequest } from "next/server";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { runIntegrityChecks } from "@/lib/integrity";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;
  return NextResponse.json({ integrity: await repo.listIntegrity(id) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "integrity:run", 10, 60_000);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;

  let force = false;
  try {
    const body = (await req.json()) as { force?: boolean } | null;
    force = Boolean(body?.force);
  } catch {
    /* empty body = use cached results where available */
  }

  const integrity = await runIntegrityChecks(id, { force });
  return NextResponse.json({ integrity });
}
