import { NextResponse, type NextRequest } from "next/server";
import { analyzeCsv } from "@/lib/data-analysis";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { getEntitlement } from "@/lib/billing";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "dataset:upload", 10);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  const entitlement = await getEntitlement(access.billingId);
  if (entitlement.plan !== "pro") {
    return NextResponse.json(
      { error: "Dataset analysis is a Pro feature", code: "upgrade_required" },
      { status: 402 },
    );
  }

  let filename: string;
  let text: string;

  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    // Data pasted directly into the platform.
    let body: { text?: unknown; filename?: unknown };
    try {
      body = (await req.json()) as { text?: unknown; filename?: unknown };
    } catch {
      return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
    }
    if (typeof body.text !== "string" || !body.text.trim()) {
      return NextResponse.json({ error: "Paste some data to analyse" }, { status: 400 });
    }
    if (body.text.length > MAX_BYTES) {
      return NextResponse.json({ error: "Pasted data is larger than 5 MB" }, { status: 413 });
    }
    filename =
      typeof body.filename === "string" && body.filename.trim()
        ? body.filename.trim().slice(0, 120)
        : "Pasted data";
    text = body.text;
  } else {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return NextResponse.json({ error: "Expected multipart form data or JSON" }, { status: 400 });
    }
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Attach a CSV file or paste data" }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "CSV is larger than 5 MB" }, { status: 413 });
    }
    if (!file.name.toLowerCase().endsWith(".csv") && file.type !== "text/csv") {
      return NextResponse.json({ error: "Only CSV files are accepted" }, { status: 415 });
    }
    filename = file.name;
    text = await file.text();
  }

  let dataset;
  try {
    dataset = analyzeCsv(filename, text);
  } catch (e) {
    return NextResponse.json(
      { error: `Could not analyse the data: ${(e as Error).message}` },
      { status: 422 },
    );
  }

  await repo.saveDataset(id, dataset);
  await repo.log(id, "dataset", `Analysed ${dataset.rows} rows from ${dataset.filename}`, {
    primitive: "api",
  });
  return NextResponse.json({ dataset });
}
