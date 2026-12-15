import { NextResponse, type NextRequest } from "next/server";
import { analyzeCsv } from "@/lib/data-analysis";
import * as repo from "@/lib/repo";
import { getOwnedProject } from "@/lib/access";
import { getEntitlement } from "@/lib/billing";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "dataset:upload", 10);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getOwnedProject(id);
  if (access.response) return access.response;
  const entitlement = await getEntitlement(access.userId);
  if (entitlement.plan !== "pro") {
    return NextResponse.json(
      { error: "Dataset analysis is a Pro feature", code: "upgrade_required" },
      { status: 402 },
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Attach a CSV file" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "CSV is larger than 5 MB" }, { status: 413 });
  }
  if (!file.name.toLowerCase().endsWith(".csv") && file.type !== "text/csv") {
    return NextResponse.json({ error: "Only CSV files are accepted" }, { status: 415 });
  }

  let dataset;
  try {
    dataset = analyzeCsv(file.name, await file.text());
  } catch (e) {
    return NextResponse.json(
      { error: `Could not analyse the CSV: ${(e as Error).message}` },
      { status: 422 },
    );
  }

  await repo.saveDataset(id, dataset);
  await repo.log(id, "dataset", `Analysed ${dataset.rows} rows from ${dataset.filename}`, {
    primitive: "api",
  });
  return NextResponse.json({ dataset });
}
