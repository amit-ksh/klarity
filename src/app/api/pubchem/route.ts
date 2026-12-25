import { NextResponse, type NextRequest } from "next/server";
import { currentUserId } from "@/lib/auth";
import { guard } from "@/lib/security";
import { lookupPubchem } from "@/lib/pubchem";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const blocked = guard(req, "pubchem:lookup", 20);
  if (blocked) return blocked;
  if (!(await currentUserId())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const query = (req.nextUrl.searchParams.get("query") ?? "").trim();
  if (!query || query.length > 120) {
    return NextResponse.json({ error: "Enter a compound name, CAS number or PubChem CID" }, { status: 400 });
  }
  try {
    const match = await lookupPubchem(query);
    if (!match) {
      return NextResponse.json({ error: `No PubChem compound found for “${query}”` }, { status: 404 });
    }
    return NextResponse.json(match);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message || "PubChem lookup failed" }, { status: 502 });
  }
}
