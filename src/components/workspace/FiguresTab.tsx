"use client";

import { useState } from "react";
import type { ChartSpec, Figure, FigureKind, ProjectBundle } from "@/lib/schemas";
import { Button, EmptyState, Panel, Tag } from "@/components/ui";
import { FigureView, ChartSvg } from "./FigureView";

const input =
  "h-10 w-full border border-line bg-panel-2 px-3 text-sm text-fg placeholder:text-muted focus:border-pink focus:outline-none";
const textarea =
  "w-full border border-line bg-panel-2 p-3 font-mono text-xs leading-5 text-fg placeholder:text-muted focus:border-pink focus:outline-none";

const MERMAID_TEMPLATES: { label: string; source: string }[] = [
  {
    label: "Flowchart",
    source: `flowchart TD
  A[Research question] --> B[Discover papers]
  B --> C[Screen & analyse]
  C --> D[Synthesise evidence]
  D --> E[Literature review]`,
  },
  {
    label: "Architecture",
    source: `flowchart LR
  UI[Next.js workspace] --> API[API routes]
  API --> DB[(DynamoDB)]
  API --> WF[Inngest pipeline]
  WF --> LLM[LLM provider]
  WF --> OA[OpenAlex / arXiv]`,
  },
  {
    label: "Sequence",
    source: `sequenceDiagram
  participant U as Researcher
  participant K as Klarity
  participant P as Pipeline
  U->>K: Ask research question
  K->>P: Start discovery
  P-->>K: Papers + insights
  K-->>U: Review library
  U->>K: Approve
  K-->>U: Review, evidence, gaps`,
  },
  {
    label: "ER diagram",
    source: `erDiagram
  PROJECT ||--o{ PAPER : contains
  PROJECT ||--o{ FIGURE : includes
  PROJECT ||--o{ NOTE : records
  PROJECT ||--|| REVIEW : synthesises`,
  },
];

const MOLECULE_SAMPLES: { label: string; smiles: string }[] = [
  { label: "Aspirin", smiles: "CC(=O)Oc1ccccc1C(=O)O" },
  { label: "Caffeine", smiles: "Cn1cnc2c1c(=O)n(C)c(=O)n2C" },
  { label: "Glucose", smiles: "OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O" },
  { label: "Ethanol", smiles: "CCO" },
];

type EditorKind = "mermaid" | "molecule" | "chart" | "image";

function kindLabel(kind: FigureKind) {
  if (kind === "mermaid") return "Diagram";
  if (kind === "molecule") return "Molecule";
  if (kind === "chart") return "Chart";
  return "Image";
}

function defaultChartSpec(bundle: ProjectBundle): ChartSpec | null {
  const numeric = bundle.dataset?.numeric ?? [];
  if (!numeric.length) return null;
  return {
    type: "bar",
    x: bundle.dataset?.columns.find((c) => c.type === "text")?.name ?? numeric[0].column,
    y: numeric[0].column,
  };
}

export function FiguresTab({
  bundle,
  onChanged,
}: {
  bundle: ProjectBundle;
  onChanged: () => void;
}) {
  const { project, figures, dataset } = bundle;
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [kind, setKind] = useState<EditorKind>("mermaid");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [source, setSource] = useState(MERMAID_TEMPLATES[0].source);
  const [chartType, setChartType] = useState<ChartSpec["type"]>("bar");
  const [chartX, setChartX] = useState("");
  const [chartY, setChartY] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resetEditor() {
    setEditorOpen(false);
    setEditingId(null);
    setTitle("");
    setCaption("");
    setKind("mermaid");
    setSource(MERMAID_TEMPLATES[0].source);
    setFile(null);
    setError(null);
    const spec = defaultChartSpec(bundle);
    setChartType(spec?.type ?? "bar");
    setChartX(spec?.x ?? "");
    setChartY(spec?.y ?? "");
  }

  function openCreate(nextKind: EditorKind = "mermaid") {
    resetEditor();
    setEditorOpen(true);
    setKind(nextKind);
    if (nextKind === "mermaid") setSource(MERMAID_TEMPLATES[0].source);
    if (nextKind === "molecule") setSource(MOLECULE_SAMPLES[0].smiles);
    if (nextKind === "chart") {
      const spec = defaultChartSpec(bundle);
      setChartType(spec?.type ?? "bar");
      setChartX(spec?.x ?? "");
      setChartY(spec?.y ?? "");
    }
  }

  function openEdit(figure: Figure) {
    resetEditor();
    setEditorOpen(true);
    setEditingId(figure.id);
    setKind(figure.kind);
    setTitle(figure.title);
    setCaption(figure.caption);
    if (figure.kind === "chart") {
      try {
        const spec = JSON.parse(figure.source) as ChartSpec;
        setChartType(spec.type);
        setChartX(spec.x);
        setChartY(spec.y);
      } catch {
        /* ignore malformed legacy spec */
      }
    } else {
      setSource(figure.source);
    }
  }

  const chartSpec: ChartSpec | null =
    kind === "chart" && chartX && chartY ? { type: chartType, x: chartX, y: chartY } : null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError("Give the figure a title.");
      return;
    }
    setBusy(true);
    try {
      if (kind === "image" && !editingId) {
        if (!file) throw new Error("Choose an image file to upload.");
        const form = new FormData();
        form.set("title", title.trim());
        form.set("caption", caption.trim());
        form.set("file", file);
        const res = await fetch(`/api/projects/${project.id}/figures/upload`, {
          method: "POST",
          body: form,
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(data.error ?? "Upload failed");
      } else {
        if (kind === "chart" && !chartSpec) throw new Error("Pick an x and a y column.");
        if (kind !== "image" && !source.trim()) throw new Error("The figure source is empty.");
        const nextSource =
          kind === "chart" ? JSON.stringify(chartSpec) : kind === "image" ? undefined : source.trim();
        if (editingId) {
          const res = await fetch(`/api/projects/${project.id}/figures/${editingId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: title.trim(),
              caption: caption.trim(),
              ...(nextSource !== undefined ? { source: nextSource } : {}),
            }),
          });
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          if (!res.ok) throw new Error(data.error ?? "Could not save the figure");
        } else {
          const res = await fetch(`/api/projects/${project.id}/figures`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              kind,
              title: title.trim(),
              caption: caption.trim(),
              source: nextSource,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          if (!res.ok) throw new Error(data.error ?? "Could not add the figure");
        }
      }
      resetEditor();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(figureId: string) {
    if (!window.confirm("Delete this figure?")) return;
    setBusy(true);
    try {
      await fetch(`/api/projects/${project.id}/figures/${figureId}`, { method: "DELETE" });
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  const numericColumns = dataset?.numeric.map((n) => n.column) ?? [];
  const allColumns = dataset?.columns.map((c) => c.name) ?? [];
  const chartRows = (dataset?.sample ?? dataset?.preview ?? []) as Record<
    string,
    string | number | null
  >[];

  return (
    <div className="space-y-4">
      <Panel
        title="Figures & diagrams"
        subtitle="Diagrams, molecular structures, data charts and uploaded images — numbered in your manuscript"
        action={
          !editorOpen ? (
            <Button size="sm" onClick={() => openCreate("mermaid")}>
              New figure
            </Button>
          ) : undefined
        }
      >
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["mermaid", "Diagram (Mermaid)"],
              ["molecule", "Molecule (SMILES)"],
              ["chart", "Chart from CSV"],
              ["image", "Upload image"],
            ] as [EditorKind, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => openCreate(value)}
              className="border border-line bg-panel-2 px-2.5 py-1.5 text-xs text-fg transition-colors hover:border-pink"
            >
              + {label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs leading-5 text-muted">
          Diagrams render from Mermaid text (flowcharts, architecture, sequence, ER). Molecules render
          from a SMILES string. Charts use the CSV dataset uploaded in the Data tab. Uploaded images
          (PNG, JPEG, WebP, SVG up to 4 MB) are ideal for structures exported from ChemDraw, PubChem or
          drawing tools.
        </p>
      </Panel>

      {editorOpen && (
        <Panel
          title={editingId ? "Edit figure" : `New ${kindLabel(kind).toLowerCase()}`}
          subtitle={
            editingId
              ? "Update the title, caption or source"
              : "Preview updates live; save to add it to the project"
          }
          action={
            <button type="button" onClick={resetEditor} className="text-xs text-muted hover:text-fg">
              Cancel
            </button>
          }
        >
          <form onSubmit={save} className="space-y-4">
            {!editingId && (
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ["mermaid", "Diagram"],
                    ["molecule", "Molecule"],
                    ["chart", "Chart"],
                    ["image", "Image"],
                  ] as [EditorKind, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setKind(value);
                      if (value === "mermaid") setSource(MERMAID_TEMPLATES[0].source);
                      if (value === "molecule") setSource(MOLECULE_SAMPLES[0].smiles);
                    }}
                    className={`h-8 px-2.5 text-xs transition-colors ${
                      kind === value ? "bg-panel-2 text-fg" : "text-muted hover:text-fg"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              <label className="block">
                <span className="label mb-1.5 block">Title</span>
                <input
                  name="figure-title"
                  className={input}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Study flow diagram"
                  required
                />
              </label>
              <label className="block">
                <span className="label mb-1.5 block">Caption</span>
                <input
                  name="figure-caption"
                  className={input}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="One sentence describing the figure"
                />
              </label>
            </div>

            {kind === "mermaid" && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="label">Template</span>
                  {MERMAID_TEMPLATES.map((t) => (
                    <button
                      key={t.label}
                      type="button"
                      onClick={() => setSource(t.source)}
                      className="border border-line px-2 py-0.5 text-xs text-muted hover:border-pink hover:text-fg"
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <textarea
                  name="figure-source"
                  rows={8}
                  className={textarea}
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  spellCheck={false}
                  aria-label="Mermaid source"
                />
                <div className="rounded-[2px] border border-line bg-panel p-4">
                  <FigureView
                    projectId={project.id}
                    dataset={dataset}
                    figure={{
                      id: "preview-mermaid",
                      kind: "mermaid",
                      title: title || "Preview",
                      caption,
                      source,
                      mime: null,
                      createdAt: "",
                      updatedAt: "",
                    }}
                  />
                </div>
              </div>
            )}

            {kind === "molecule" && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="label">Examples</span>
                  {MOLECULE_SAMPLES.map((m) => (
                    <button
                      key={m.label}
                      type="button"
                      onClick={() => setSource(m.smiles)}
                      className="border border-line px-2 py-0.5 text-xs text-muted hover:border-pink hover:text-fg"
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <input
                  name="figure-source"
                  className={`${input} font-mono`}
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  placeholder="SMILES, e.g. CC(=O)Oc1ccccc1C(=O)O"
                  aria-label="SMILES string"
                  spellCheck={false}
                />
                <div className="rounded-[2px] border border-line bg-panel p-4">
                  <FigureView
                    projectId={project.id}
                    dataset={dataset}
                    figure={{
                      id: "preview-molecule",
                      kind: "molecule",
                      title: title || "Preview",
                      caption,
                      source,
                      mime: null,
                      createdAt: "",
                      updatedAt: "",
                    }}
                  />
                </div>
              </div>
            )}

            {kind === "chart" && (
              <div className="space-y-3">
                {!dataset ? (
                  <p className="border border-line bg-panel-2 px-3 py-2 text-xs text-muted">
                    No dataset yet — upload a CSV in the Data tab first, then come back to build a chart.
                  </p>
                ) : (
                  <>
                    <div className="grid gap-3 md:grid-cols-3">
                      <label className="block">
                        <span className="label mb-1.5 block">Chart type</span>
                        <select
                          className={input}
                          value={chartType}
                          onChange={(e) => setChartType(e.target.value as ChartSpec["type"])}
                        >
                          <option value="bar">Bar</option>
                          <option value="line">Line</option>
                          <option value="scatter">Scatter</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="label mb-1.5 block">X column</span>
                        <select className={input} value={chartX} onChange={(e) => setChartX(e.target.value)}>
                          <option value="">Choose…</option>
                          {allColumns.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="label mb-1.5 block">Y column</span>
                        <select className={input} value={chartY} onChange={(e) => setChartY(e.target.value)}>
                          <option value="">Choose…</option>
                          {numericColumns.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="rounded-[2px] border border-line bg-panel p-4">
                      {chartSpec ? (
                        <ChartSvg spec={chartSpec} rows={chartRows} />
                      ) : (
                        <p className="text-xs text-muted">Pick x and y columns to preview the chart.</p>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {kind === "image" && (
              <div className="space-y-3">
                {!editingId && (
                  <label className="block">
                    <span className="label mb-1.5 block">Image file</span>
                    <input
                      name="figure-file"
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                      className="block w-full text-xs text-muted file:mr-2 file:border file:border-line file:bg-panel-2 file:px-2 file:py-1.5 file:text-xs file:text-fg"
                    />
                    <span className="mt-1 block text-[11px] text-muted">
                      PNG, JPEG, WebP, GIF or SVG up to 4 MB — e.g. a molecular structure exported from
                      ChemDraw or PubChem, or an architecture drawing.
                    </span>
                  </label>
                )}
                {editingId && <Tag tone="lilac">Image content cannot be replaced — delete and re-upload to change it.</Tag>}
              </div>
            )}

            {error && (
              <p className="border border-ember/40 bg-ember/10 px-3 py-2 text-xs text-ember" role="alert">
                {error}
              </p>
            )}

            <Button type="submit" loading={busy} disabled={kind === "chart" && !dataset}>
              {editingId ? "Save changes" : "Add figure"}
            </Button>
          </form>
        </Panel>
      )}

      {figures.length === 0 ? (
        <EmptyState
          title="No figures yet"
          description="Create a diagram, molecule or chart, or upload an image. Figures are numbered in order and added to the Figures section of the manuscript."
        />
      ) : (
        <div className="space-y-4">
          {figures.map((figure, index) => (
            <Panel
              key={figure.id}
              title={`Figure ${index + 1}. ${figure.title}`}
              subtitle={figure.caption || `${kindLabel(figure.kind)} · no caption`}
              action={
                <div className="flex items-center gap-2">
                  <Tag tone="lilac">{kindLabel(figure.kind)}</Tag>
                  <button
                    type="button"
                    onClick={() => openEdit(figure)}
                    className="text-xs text-muted hover:text-fg"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => remove(figure.id)}
                    className="text-xs text-muted hover:text-ember"
                  >
                    Delete
                  </button>
                </div>
              }
            >
              <FigureView figure={figure} projectId={project.id} dataset={dataset} />
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
