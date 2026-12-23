"use client";

import { useState } from "react";
import type { ProjectBundle } from "@/lib/schemas";
import { Button, EmptyState, MetaRow, Panel, Tag } from "@/components/ui";
import { PatientDataNote } from "./PatientDataNote";
import { Can } from "./role";

const fmt = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : "—");

export function DataTab({ bundle, onUploaded }: { bundle: ProjectBundle; onUploaded: () => void }) {
  const { dataset } = bundle;
  const [file, setFile] = useState<File | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [pasteName, setPasteName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload() {
    if (!file) return;
    setUploading(true);
    setError(null);
    const form = new FormData();
    form.set("file", file);
    try {
      const res = await fetch(`/api/projects/${bundle.project.id}/dataset`, {
        method: "POST",
        body: form,
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      setFile(null);
      onUploaded();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function analyzePasted() {
    if (!pasteText.trim()) return;
    setUploading(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${bundle.project.id}/dataset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: pasteText, filename: pasteName.trim() || undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not analyse the data");
      setPasteText("");
      setPasteName("");
      onUploaded();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-4">
      <Can role="editor">
        <Panel title="Dataset" subtitle="Enter data directly or upload a file — descriptive statistics, correlations and tests">
          <div className="space-y-5">
            <div>
              <span className="label mb-1.5 block">Enter or paste data</span>
              <textarea
                name="dataset-paste"
                rows={7}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                spellCheck={false}
                className="w-full border border-line bg-panel-2 p-3 font-mono text-xs leading-5 text-fg placeholder:text-muted focus:border-pink focus:outline-none"
                placeholder={
                  "Paste CSV, tab-separated data (Excel / Google Sheets), a Markdown table or semicolon-separated values.\nFirst row = column names.\n\ne.g.\ngroup,score,confidence\ncontrol,42,0.61\ntreatment,58,0.78"
                }
              />
              <div className="mt-2 flex flex-wrap items-end gap-3">
                <label className="min-w-0 flex-1">
                  <span className="label mb-1.5 block">Dataset name (optional)</span>
                  <input
                    name="dataset-name"
                    value={pasteName}
                    onChange={(e) => setPasteName(e.target.value)}
                    className="h-10 w-full border border-line bg-panel-2 px-3 text-sm text-fg placeholder:text-muted focus:border-pink focus:outline-none"
                    placeholder="e.g. Pilot survey results"
                  />
                </label>
                <Button onClick={analyzePasted} loading={uploading} disabled={!pasteText.trim()}>
                  Analyse data
                </Button>
              </div>
            </div>

            <div className="border-t border-line pt-4">
              <span className="label mb-1.5 block">Or upload a CSV file</span>
              <div className="flex flex-wrap items-end gap-3">
                <label className="min-w-0 flex-1">
                  <input
                    type="file"
                    accept="text/csv,.csv"
                    aria-label="CSV file"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    className="block w-full text-xs text-muted file:mr-2 file:border file:border-line file:bg-panel-2 file:px-2 file:py-1.5 file:text-xs file:text-fg"
                  />
                </label>
                <Button variant="secondary" onClick={upload} loading={uploading} disabled={!file}>
                  Analyse CSV
                </Button>
              </div>
            </div>
          </div>
          {error && (
            <p className="mt-2 border border-ember/40 bg-ember/10 px-2 py-1 text-xs text-ember" role="alert">
              {error}
            </p>
          )}
          <p className="mt-3 text-[11px] leading-4 text-muted">
            Up to 5 MB. The data is analysed in memory; the summary statistics and a sample of up to 200
            rows (used for charts) are stored with the project.
          </p>
          <PatientDataNote />
        </Panel>
      </Can>

      {!dataset ? (
        <EmptyState
          title="No dataset analysed yet"
          description="Paste your data or upload a CSV to get descriptive statistics, correlations and group tests. These feed the Methods and Results sections of the full paper."
        />
      ) : (
        <>
          <Panel
            title={dataset.filename}
            subtitle={`${dataset.rows} rows · ${dataset.columns.length} columns`}
            action={<Tag tone="mint">{dataset.numeric.length} numeric</Tag>}
          >
            <MetaRow
              items={[
                { label: "Rows", value: dataset.rows },
                { label: "Columns", value: dataset.columns.length },
                { label: "Numeric", value: dataset.numeric.length },
                { label: "Correlations", value: dataset.correlations.length },
              ]}
            />
          </Panel>

          <Panel title="Numeric summary" subtitle="Descriptive statistics per numeric column">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-xs">
                <thead className="border-b border-line text-muted">
                  <tr>
                    {["Column", "n", "Missing", "Mean", "Median", "SD", "Min", "Max"].map((h) => (
                      <th key={h} className="py-2 pr-3 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {dataset.numeric.map((row) => (
                    <tr key={row.column}>
                      <td className="py-2 pr-3 font-medium text-fg">{row.column}</td>
                      <td className="py-2 pr-3 font-mono">{row.n}</td>
                      <td className="py-2 pr-3 font-mono">{row.missing}</td>
                      <td className="py-2 pr-3 font-mono">{fmt(row.mean)}</td>
                      <td className="py-2 pr-3 font-mono">{fmt(row.median)}</td>
                      <td className="py-2 pr-3 font-mono">{fmt(row.std)}</td>
                      <td className="py-2 pr-3 font-mono">{fmt(row.min)}</td>
                      <td className="py-2 pr-3 font-mono">{fmt(row.max)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="Correlations" subtitle="Pearson r between numeric columns">
            {dataset.correlations.length === 0 ? (
              <p className="text-sm text-muted">No correlations with enough complete rows.</p>
            ) : (
              <ul className="space-y-3">
                {dataset.correlations.map((c) => (
                  <li key={`${c.a}-${c.b}`}>
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-fg">
                        {c.a} <span className="text-muted">vs</span> {c.b}
                      </span>
                      <span className="font-mono text-muted">r = {c.r.toFixed(2)}</span>
                    </div>
                    <div className="mt-1 h-1 w-full bg-line">
                      <div
                        className={c.r >= 0 ? "h-full bg-mint" : "h-full bg-ember"}
                        style={{ width: `${Math.min(100, Math.abs(c.r) * 100)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {(dataset.regressions?.length ?? 0) > 0 && (
            <Panel
              title="Linear regressions"
              subtitle="Ordinary least squares between numeric columns, with two-sided p-value"
            >
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-xs">
                  <thead className="border-b border-line text-muted">
                    <tr>
                      {["Outcome (y)", "Predictor (x)", "Slope", "Intercept", "R²", "p", "n"].map((h) => (
                        <th key={h} className="py-2 pr-3 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {dataset.regressions!.map((r) => (
                      <tr key={`${r.x}-${r.y}`}>
                        <td className="py-2 pr-3 font-medium text-fg">{r.y}</td>
                        <td className="py-2 pr-3">{r.x}</td>
                        <td className="py-2 pr-3 font-mono">{r.slope}</td>
                        <td className="py-2 pr-3 font-mono">{r.intercept}</td>
                        <td className="py-2 pr-3 font-mono">{r.r2}</td>
                        <td className="py-2 pr-3 font-mono">{r.p == null ? "—" : r.p < 0.001 ? "<0.001" : r.p}</td>
                        <td className="py-2 pr-3 font-mono">{r.n}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {(dataset.tests?.length ?? 0) > 0 && (
            <Panel
              title="Group comparisons"
              subtitle="Welch t-test for two groups · one-way ANOVA for three or more, with effect size"
            >
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="border-b border-line text-muted">
                    <tr>
                      {["Test", "Groups", "Value", "Statistic", "p", "Effect size"].map((h) => (
                        <th key={h} className="py-2 pr-3 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {dataset.tests!.map((t, i) => (
                      <tr key={`${t.kind}-${t.groupColumn}-${t.valueColumn}-${i}`}>
                        <td className="py-2 pr-3 font-medium text-fg">
                          {t.kind === "t-test" ? "Welch t-test" : "One-way ANOVA"}
                        </td>
                        <td className="py-2 pr-3">
                          {t.groupColumn} ({t.groups.map((g) => `${g.name}: n=${g.n}, M=${fmt(g.mean)}`).join("; ")})
                        </td>
                        <td className="py-2 pr-3">{t.valueColumn}</td>
                        <td className="py-2 pr-3 font-mono">
                          {t.kind === "t-test" ? `t = ${t.statistic}` : `F = ${t.statistic}`}
                        </td>
                        <td className="py-2 pr-3 font-mono">
                          {t.p == null ? "—" : t.p < 0.001 ? "<0.001" : t.p}
                        </td>
                        <td className="py-2 pr-3 font-mono">
                          {t.effectSize == null ? "—" : `${t.effectLabel} = ${t.effectSize}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          <Panel title="Preview" subtitle="First five rows">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="border-b border-line text-muted">
                  <tr>
                    {dataset.columns.map((c) => (
                      <th key={c.name} className="py-2 pr-3 font-medium">
                        {c.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {dataset.preview.map((row, i) => (
                    <tr key={i}>
                      {dataset.columns.map((c) => (
                        <td key={c.name} className="py-2 pr-3 font-mono text-muted">
                          {row[c.name] == null ? "—" : String(row[c.name])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
