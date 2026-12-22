import { NextResponse, type NextRequest } from "next/server";
import { getProjectAccess } from "@/lib/access";
import { listVersions } from "@/lib/history";
import { DraftKindSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

/** Version list without the text: `?doc=review` or `?doc=manuscript`, or both when omitted. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;
  const doc = DraftKindSchema.optional().safeParse(req.nextUrl.searchParams.get("doc") ?? undefined);
  if (!doc.success) return NextResponse.json({ error: "doc must be review or manuscript" }, { status: 400 });
  return NextResponse.json({ versions: await listVersions(id, doc.data) });
}
