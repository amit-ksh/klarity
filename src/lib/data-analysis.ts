import type { DatasetAnalysis, NumericSummary } from "./schemas";

/** Minimal RFC-4180-ish CSV parser (quotes, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const number = (value: string | undefined) => {
  if (value == null || value.trim() === "") return null;
  const n = Number(value.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function summary(column: string, raw: string[], rowCount: number): NumericSummary {
  const values = raw.map(number).filter((n): n is number => n != null);
  const n = values.length;
  const mean = n ? values.reduce((a, b) => a + b, 0) / n : 0;
  const variance = n > 1 ? values.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1) : 0;
  return {
    column,
    n,
    missing: rowCount - n,
    mean,
    median: n ? median(values) : 0,
    std: Math.sqrt(variance),
    min: n ? Math.min(...values) : 0,
    max: n ? Math.max(...values) : 0,
  };
}

function pearson(a: number[], b: number[]) {
  const n = Math.min(a.length, b.length);
  if (n < 3) return null;
  const ma = a.reduce((x, y) => x + y, 0) / n;
  const mb = b.reduce((x, y) => x + y, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i] - ma;
    const y = b[i] - mb;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  if (!da || !db) return null;
  return num / Math.sqrt(da * db);
}

/** Descriptive statistics + Pearson correlations for a CSV dataset. */
export function analyzeCsv(filename: string, text: string): DatasetAnalysis {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error("The CSV needs a header row and at least one data row.");
  const headers = rows[0].map((h, i) => h.trim() || `column_${i + 1}`);
  const data = rows.slice(1, 5001);
  const columns = headers.map((name, i) => {
    const raw = data.map((r) => r[i] ?? "");
    const numericCount = raw.filter((v) => number(v) != null).length;
    return {
      name,
      type: (numericCount >= Math.max(2, data.length * 0.8) ? "numeric" : "text") as
        | "numeric"
        | "text",
    };
  });

  const numericColumns = columns.filter((c) => c.type === "numeric");
  const summaries = numericColumns.map((c) =>
    summary(
      c.name,
      data.map((r) => r[headers.indexOf(c.name)] ?? ""),
      data.length,
    ),
  );

  const correlations = [];
  for (let i = 0; i < numericColumns.length; i++) {
    for (let j = i + 1; j < numericColumns.length; j++) {
      const aName = numericColumns[i].name;
      const bName = numericColumns[j].name;
      const a: number[] = [];
      const b: number[] = [];
      for (const row of data) {
        const av = number(row[headers.indexOf(aName)]);
        const bv = number(row[headers.indexOf(bName)]);
        if (av != null && bv != null) {
          a.push(av);
          b.push(bv);
        }
      }
      const r = pearson(a, b);
      if (r != null) correlations.push({ a: aName, b: bName, r: Number(r.toFixed(3)) });
    }
  }

  const toRecord = (row: string[]) => {
    const record: Record<string, string | number | null> = {};
    headers.forEach((header, i) => {
      const raw = row[i] ?? "";
      const numeric = numericColumns.some((c) => c.name === header) ? number(raw) : null;
      record[header] = raw === "" ? null : numeric ?? raw;
    });
    return record;
  };

  const preview = data.slice(0, 5).map(toRecord);
  const sample = data.slice(0, 200).map(toRecord);

  return {
    filename,
    rows: data.length,
    columns,
    numeric: summaries,
    correlations: correlations.slice(0, 20),
    preview,
    sample,
    createdAt: new Date().toISOString(),
  };
}
