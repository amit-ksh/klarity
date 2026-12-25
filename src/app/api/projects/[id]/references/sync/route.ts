import { NextResponse, type NextRequest } from "next/server";
import { getProjectAccess } from "@/lib/access";
import { ReferenceError } from "@/lib/reference-managers";
import { getLink, syncReferences } from "@/lib/reference-sync";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "references:sync", 6);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  const link = await getLink(id);
  if (!link) return NextResponse.json({ error: "Choose a collection first" }, { status: 409 });
  // It reads and writes that person's own library, so only they can start it.
  if (link.userId !== access.userId) {
    return NextResponse.json({ error: `Only ${link.userName} can sync this collection` }, { status: 403 });
  }
  try {
    return NextResponse.json(await syncReferences(access.project, link));
  } catch (e) {
    if (e instanceof ReferenceError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
