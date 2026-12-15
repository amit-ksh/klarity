import { NextResponse, type NextRequest } from "next/server";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

type PubChemProperty = {
  Title?: string;
  SMILES?: string;
  ConnectivitySMILES?: string;
  CanonicalSMILES?: string;
  IsomericSMILES?: string;
  MolecularFormula?: string;
};

type PubChemResponse = {
  PropertyTable?: {
    Properties?: PubChemProperty[];
  };
};

export async function GET(req: NextRequest) {
  const blocked = guard(req, "pubchem:lookup", 20);
  if (blocked) return blocked;
  const query = (req.nextUrl.searchParams.get("query") ?? "").trim();
  if (!query || query.length > 120) {
    return NextResponse.json({ error: "Enter a compound name, CAS number or PubChem CID" }, { status: 400 });
  }
  try {
    const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(query)}/property/CanonicalSMILES,IsomericSMILES,Title,MolecularFormula/JSON`;
    const res = await fetch(url, { cache: "no-store" });
    if (res.status === 404) {
      return NextResponse.json({ error: `No PubChem compound found for “${query}”` }, { status: 404 });
    }
    if (!res.ok) {
      return NextResponse.json({ error: `PubChem lookup failed (${res.status})` }, { status: 502 });
    }
    const json = (await res.json()) as PubChemResponse;
    const props = json.PropertyTable?.Properties?.[0];
    const smiles =
      props?.IsomericSMILES ||
      props?.SMILES ||
      props?.CanonicalSMILES ||
      props?.ConnectivitySMILES;
    if (!smiles) {
      return NextResponse.json({ error: "PubChem returned no structure" }, { status: 422 });
    }
    return NextResponse.json({
      title: props?.Title ?? query,
      smiles,
      formula: props?.MolecularFormula ?? null,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message || "PubChem lookup failed" }, { status: 502 });
  }
}
