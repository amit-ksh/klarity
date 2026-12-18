import type { DatasetAnalysis, GroupTest, NumericSummary, Regression } from "./schemas";

/** Minimal RFC-4180-ish delimited parser (quotes, escaped quotes, CRLF). */
export function parseDelimited(text: string, delimiter: string): string[][] {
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
    if (ch === '"' && field === "") {
      quoted = true;
    } else if (ch === delimiter) {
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

/** Parse CSV text. */
export function parseCsv(text: string): string[][] {
  return parseDelimited(text, ",");
}

/**
 * Parse tabular text in whatever shape the user pasted it: CSV, tab-separated
 * (Excel / Sheets clipboard), semicolon-separated, or a Markdown table.
 */
export function parseTabularText(text: string): string[][] {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  const lines = normalized
    .split("\n")
    .filter((line) => line.trim() !== "");

  // Markdown table: header row with pipes followed by a |---|:---:| separator row.
  const sepIndex = lines.findIndex((line) =>
    /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line),
  );
  if (sepIndex > 0 && lines[0].includes("|")) {
    const splitRow = (line: string) =>
      line
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((cell) => cell.trim());
    const rows = [splitRow(lines[0])];
    for (let i = sepIndex + 1; i < lines.length; i++) rows.push(splitRow(lines[i]));
    return rows.filter((r) => r.some((c) => c !== ""));
  }

  const sample = lines.slice(0, 20).join("\n");
  const tabs = (sample.match(/\t/g) ?? []).length;
  const semis = (sample.match(/;/g) ?? []).length;
  const commas = (sample.match(/,/g) ?? []).length;
  if (tabs > 0 && tabs >= commas && tabs >= semis) return parseDelimited(normalized, "\t");
  if (semis > commas && semis >= 2) return parseDelimited(normalized, ";");
  return parseCsv(normalized);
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

function logGamma(x: number) {
  const cof = [
    76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155,
    0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += cof[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/** Regularized incomplete beta I_x(a, b) via continued fraction (Numerical Recipes). */
function betaIncomplete(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  const betacf = (aa: number, bb: number, xx: number) => {
    const MAXIT = 200;
    const EPS = 3e-12;
    const FPMIN = 1e-300;
    const qab = aa + bb;
    const qap = aa + 1;
    const qam = aa - 1;
    let c = 1;
    let d = 1 - (qab * xx) / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= MAXIT; m++) {
      const m2 = 2 * m;
      let aaa = (m * (bb - m) * xx) / ((qam + m2) * (aa + m2));
      d = 1 + aaa * d;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aaa / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      h *= d * c;
      aaa = (-(aa + m) * (qab + m) * xx) / ((aa + m2) * (qap + m2));
      d = 1 + aaa * d;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aaa / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  };
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

function tTwoSidedP(t: number, df: number): number | null {
  if (!Number.isFinite(t) || df <= 0) return null;
  const x = df / (df + t * t);
  return Number(betaIncomplete(x, df / 2, 0.5).toFixed(4));
}

function fRightTailP(f: number, df1: number, df2: number): number | null {
  if (!Number.isFinite(f) || f < 0 || df1 <= 0 || df2 <= 0) return null;
  const x = df2 / (df2 + df1 * f);
  return Number(betaIncomplete(x, df2 / 2, df1 / 2).toFixed(4));
}

function pearsonP(r: number, n: number): number | null {
  if (n < 3 || Math.abs(r) >= 1) return n >= 3 && Math.abs(r) >= 1 ? 0 : null;
  const t = r * Math.sqrt((n - 2) / (1 - r * r));
  return tTwoSidedP(t, n - 2);
}

function linearRegression(
  xName: string,
  yName: string,
  xs: number[],
  ys: number[],
): Regression | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (!sxx || !syy) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const r = sxy / Math.sqrt(sxx * syy);
  return {
    x: xName,
    y: yName,
    slope: Number(slope.toFixed(4)),
    intercept: Number(intercept.toFixed(4)),
    r2: Number((r * r).toFixed(4)),
    n,
    p: pearsonP(r, n),
  };
}

function groupTests(
  headers: string[],
  data: string[][],
  columns: { name: string; type: "numeric" | "text" }[],
  numericColumns: { name: string }[],
): GroupTest[] {
  const tests: GroupTest[] = [];
  const groupCols = columns.filter((c) => c.type === "text");
  for (const groupCol of groupCols) {
    const gIndex = headers.indexOf(groupCol.name);
    const groupValues = data.map((r) => (r[gIndex] ?? "").trim()).filter(Boolean);
    const distinct = Array.from(new Set(groupValues));
    if (distinct.length < 2 || distinct.length > 12) continue;
    for (const numCol of numericColumns) {
      const vIndex = headers.indexOf(numCol.name);
      const buckets = new Map<string, number[]>();
      for (const row of data) {
        const g = (row[gIndex] ?? "").trim();
        const v = number(row[vIndex]);
        if (!g || v == null) continue;
        const list = buckets.get(g) ?? [];
        list.push(v);
        buckets.set(g, list);
      }
      const groups = Array.from(buckets.entries())
        .filter(([, values]) => values.length > 0)
        .map(([name, values]) => ({
          name,
          values,
          n: values.length,
          mean: values.reduce((a, b) => a + b, 0) / values.length,
        }));
      if (groups.length < 2) continue;

      if (groups.length === 2) {
        const [a, b] = groups;
        if (a.n < 2 || b.n < 2) continue;
        const variance = (values: number[], mean: number) =>
          values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1);
        const va = variance(a.values, a.mean);
        const vb = variance(b.values, b.mean);
        const se = Math.sqrt(va / a.n + vb / b.n);
        if (!se) continue;
        const t = (a.mean - b.mean) / se;
        const df =
          (va / a.n + vb / b.n) ** 2 /
          ((va / a.n) ** 2 / (a.n - 1) + (vb / b.n) ** 2 / (b.n - 1));
        const pooled = Math.sqrt(
          ((a.n - 1) * va + (b.n - 1) * vb) / (a.n + b.n - 2),
        );
        const d = pooled ? (a.mean - b.mean) / pooled : null;
        tests.push({
          kind: "t-test",
          groupColumn: groupCol.name,
          valueColumn: numCol.name,
          groups: groups.map(({ name, n, mean }) => ({ name, n, mean: Number(mean.toFixed(4)) })),
          statistic: Number(t.toFixed(4)),
          p: tTwoSidedP(t, df),
          effectSize: d == null ? null : Number(d.toFixed(3)),
          effectLabel: "Cohen's d",
        });
      } else {
        const all = groups.flatMap((g) => g.values);
        const grand = all.reduce((a, b) => a + b, 0) / all.length;
        let ssb = 0;
        let ssw = 0;
        for (const g of groups) {
          ssb += g.n * (g.mean - grand) ** 2;
          ssw += g.values.reduce((sum, v) => sum + (v - g.mean) ** 2, 0);
        }
        const df1 = groups.length - 1;
        const df2 = all.length - groups.length;
        if (df2 <= 0 || ssw === 0) continue;
        const f = (ssb / df1) / (ssw / df2);
        const eta2 = ssb / (ssb + ssw);
        tests.push({
          kind: "anova",
          groupColumn: groupCol.name,
          valueColumn: numCol.name,
          groups: groups.map(({ name, n, mean }) => ({ name, n, mean: Number(mean.toFixed(4)) })),
          statistic: Number(f.toFixed(4)),
          p: fRightTailP(f, df1, df2),
          effectSize: Number(eta2.toFixed(3)),
          effectLabel: "η²",
        });
      }
      if (tests.length >= 12) return tests;
    }
  }
  return tests;
}

/** Descriptive statistics + Pearson correlations for a CSV dataset. */
export function analyzeCsv(filename: string, text: string): DatasetAnalysis {
  const rows = parseTabularText(text);
  if (rows.length < 2) throw new Error("The data needs a header row and at least one data row.");
  if (rows[0].length > 40) throw new Error("The data has more than 40 columns — split it into smaller tables.");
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

  const regressions: Regression[] = [];
  for (let i = 0; i < numericColumns.length; i++) {
    for (let j = 0; j < numericColumns.length; j++) {
      if (i === j) continue;
      const xName = numericColumns[i].name;
      const yName = numericColumns[j].name;
      const xs: number[] = [];
      const ys: number[] = [];
      for (const row of data) {
        const xv = number(row[headers.indexOf(xName)]);
        const yv = number(row[headers.indexOf(yName)]);
        if (xv != null && yv != null) {
          xs.push(xv);
          ys.push(yv);
        }
      }
      const reg = linearRegression(xName, yName, xs, ys);
      if (reg) regressions.push(reg);
    }
  }

  const tests = groupTests(headers, data, columns, numericColumns);

  const preview = data.slice(0, 5).map(toRecord);
  const sample = data.slice(0, 200).map(toRecord);

  return {
    filename,
    rows: data.length,
    columns,
    numeric: summaries,
    correlations: correlations.slice(0, 20),
    regressions: regressions.slice(0, 20),
    tests,
    preview,
    sample,
    createdAt: new Date().toISOString(),
  };
}
