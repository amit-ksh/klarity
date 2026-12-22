import { NextResponse, type NextRequest } from "next/server";
import { getProjectAccess } from "@/lib/access";
import { getVersion, nameVersion } from "@/lib/history";
import { NameVersionInput } from "@/lib/schemas";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; versionId: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { id, versionId } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;
  const found = await getVersion(id, versionId);
  if (!found) return NextResponse.json({ error: "Version not found" }, { status: 404 });
  return NextResponse.json(found);
}

/** Name a version, or clear its name with an empty label. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const blocked = guard(req, "versions:name", 60);
  if (blocked) return blocked;
  const { id, versionId } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = NameVersionInput.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Use up to 80 characters" }, { status: 400 });
  const version = await nameVersion(id, versionId, parsed.data.label || null);
  if (!version) return NextResponse.json({ error: "Version not found" }, { status: 404 });
  return NextResponse.json({ version });
}
