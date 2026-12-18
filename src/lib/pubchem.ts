import "server-only";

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

export type PubChemMatch = {
  title: string;
  smiles: string;
  formula: string | null;
};

/**
 * Look up a compound on PubChem by name, CAS number or CID.
 * Returns null when PubChem has no match; throws on network / upstream failures.
 */
export async function lookupPubchem(query: string): Promise<PubChemMatch | null> {
  const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(query)}/property/CanonicalSMILES,IsomericSMILES,Title,MolecularFormula/JSON`;
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`PubChem lookup failed (${res.status})`);
  const json = (await res.json()) as PubChemResponse;
  const props = json.PropertyTable?.Properties?.[0];
  const smiles =
    props?.IsomericSMILES || props?.SMILES || props?.CanonicalSMILES || props?.ConnectivitySMILES;
  if (!smiles) return null;
  return {
    title: props?.Title ?? query,
    smiles,
    formula: props?.MolecularFormula ?? null,
  };
}
