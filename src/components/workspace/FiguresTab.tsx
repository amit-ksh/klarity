"use client";

import { useState } from "react";
import type {
  ChartSpec,
  DatasetAnalysis,
  Figure,
  FigureKind,
  ProjectBundle,
  TableSpec,
} from "@/lib/schemas";
import { Button, EmptyState, Panel, Tag } from "@/components/ui";
import { embeddedIds, figureHeading, numberEmbeds } from "@/lib/embeds";
import { FigureView, ChartSvg } from "./FigureView";
import { Can, useCan } from "./role";

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50) || "figure";

function triggerDownload(url: string, filename: string, revoke: boolean) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (revoke) window.setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

const input =
  "h-10 w-full border border-line bg-panel-2 px-3 text-sm text-fg placeholder:text-muted focus:border-pink focus:outline-none";
const textarea =
  "w-full border border-line bg-panel-2 p-3 font-mono text-xs leading-5 text-fg placeholder:text-muted focus:border-pink focus:outline-none";

type CreateKind = "diagram" | "molecule" | "chart" | "table" | "image";
type StorageKind = "mermaid" | "molecule" | "chart" | "table" | "image";

const storageKind = (kind: CreateKind): StorageKind => (kind === "diagram" ? "mermaid" : kind);
const createKind = (kind: FigureKind): CreateKind => (kind === "mermaid" ? "diagram" : kind);

function kindLabel(kind: FigureKind) {
  if (kind === "mermaid") return "Diagram";
  if (kind === "molecule") return "Molecule";
  if (kind === "chart") return "Chart";
  if (kind === "table") return "Table";
  return "Image";
}

const KINDS: [CreateKind, string][] = [
  ["diagram", "Diagram"],
  ["molecule", "Molecule"],
  ["chart", "Chart"],
  ["table", "Table"],
  ["image", "Image"],
];

type Draft = { source: string; engine: string };

function defaultChartSpec(bundle: ProjectBundle): ChartSpec | null {
  const numeric = bundle.dataset?.numeric ?? [];
  if (!numeric.length) return null;
  return {
    type: "bar",
    x: bundle.dataset?.columns.find((c) => c.type === "text")?.name ?? numeric[0].column,
    y: numeric[0].column,
  };
}

/** Serialise a chart/table figure's rows as CSV for the edit box. */
function figureCsv(figure: Figure, dataset: DatasetAnalysis | null | undefined): string {
  const escape = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const toCsv = (cols: string[], rows: Record<string, string | number | null>[]) =>
    [cols.map(escape).join(","), ...rows.map((r) => cols.map((c) => escape(r[c])).join(","))].join("\n");

  try {
    if (figure.kind === "chart") {
      const spec = JSON.parse(figure.source) as ChartSpec;
      if (spec.rows?.length) {
        return toCsv(Object.keys(spec.rows[0]), spec.rows as Record<string, string | number | null>[]);
      }
    }
    if (figure.kind === "table") {
      const spec = JSON.parse(figure.source) as TableSpec;
      const rows = spec.rows.map((row) => {
        const r: Record<string, string | number | null> = {};
        spec.columns.forEach((c, i) => (r[c] = row[i] ?? null));
        return r;
      });
      return toCsv(spec.columns, rows);
    }
  } catch {
    /* fall through to the dataset */
  }
  if (dataset && (dataset.sample?.length || dataset.preview.length)) {
    return toCsv(
      dataset.columns.map((c) => c.name),
      (dataset.sample ?? dataset.preview) as Record<string, string | number | null>[],
    );
  }
  return "";
}

export function FiguresTab({
  bundle,
  onChanged,
}: {
  bundle: ProjectBundle;
  onChanged: () => void;
}) {
  const canEdit = useCan("editor");
  const { project, figures, dataset } = bundle;
  const labels = numberEmbeds(bundle.manuscript?.markdown, figures);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [kind, setKind] = useState<CreateKind>("diagram");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  /** Natural-language description or pasted data that the AI turns into a figure. */
  const [prompt, setPrompt] = useState("");
  /** Optional extra instruction, e.g. "make it a line chart". */
  const [instruction, setInstruction] = useState("");
  /** Generated or edited source waiting to be saved. */
  const [draft, setDraft] = useState<Draft | null>(null);
  /** Keep the original source while editing so unchanged figures save as-is. */
  const [existingSource, setExistingSource] = useState<string | null>(null);
  /** Initial CSV shown in the edit box, to flag unsaved data edits. */
  const [editDataInitial, setEditDataInitial] = useState("");
  const [dataMode, setDataMode] = useState<"paste" | "dataset">("paste");
  const [chartType, setChartType] = useState<ChartSpec["type"]>("bar");
  const [chartX, setChartX] = useState("");
  const [chartY, setChartY] = useState("");
  const [tableColumns, setTableColumns] = useState<string[]>([]);
  const [tableRows, setTableRows] = useState(8);
  const [file, setFile] = useState<File | null>(null);
  const [generating, setGenerating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [genError, setGenError] = useState<string | null>(null);

  const numericColumns = dataset?.numeric.map((n) => n.column) ?? [];
  const allColumns = dataset?.columns.map((c) => c.name) ?? [];
  const chartRows = (dataset?.sample ?? dataset?.preview ?? []) as Record<
    string,
    string | number | null
  >[];

  function resetEditor() {
    setEditorOpen(false);
    setEditingId(null);
    setTitle("");
    setCaption("");
    setKind("diagram");
    setPrompt("");
    setInstruction("");
    setDraft(null);
    setExistingSource(null);
    setEditDataInitial("");
    setDataMode("paste");
    setFile(null);
    setError(null);
    setGenError(null);
    setTableColumns(dataset?.columns.map((c) => c.name).slice(0, 4) ?? []);
    const spec = defaultChartSpec(bundle);
    setChartType(spec?.type ?? "bar");
    setChartX(spec?.x ?? "");
    setChartY(spec?.y ?? "");
    setTableRows(8);
  }

  function openCreate(nextKind: CreateKind = "diagram") {
    resetEditor();
    setEditorOpen(true);
    setKind(nextKind);
  }

  function switchKind(nextKind: CreateKind) {
    setKind(nextKind);
    setDraft(null);
    setGenError(null);
    setError(null);
    setPrompt("");
    setInstruction("");
    setDataMode("paste");
  }

  function openEdit(figure: Figure) {
    resetEditor();
    setEditorOpen(true);
    setEditingId(figure.id);
    setKind(createKind(figure.kind));
    setTitle(figure.title);
    setCaption(figure.caption);
    setExistingSource(figure.source);
    setDraft({ source: figure.source, engine: "existing" });
    if (figure.kind === "chart") {
      setDataMode("paste");
      const csv = figureCsv(figure, dataset);
      setPrompt(csv);
      setEditDataInitial(csv);
      try {
        const spec = JSON.parse(figure.source) as ChartSpec;
        setChartType(spec.type);
        setChartX(spec.x);
        setChartY(spec.y);
      } catch {
        /* ignore malformed legacy spec */
      }
    } else if (figure.kind === "table") {
      setDataMode("paste");
      const csv = figureCsv(figure, dataset);
      setPrompt(csv);
      setEditDataInitial(csv);
      try {
        const spec = JSON.parse(figure.source) as TableSpec;
        setTableColumns(spec.columns);
        setTableRows(Math.max(1, spec.rows.length));
      } catch {
        /* ignore */
      }
    }
  }

  const datasetChartSpec: ChartSpec | null =
    !editingId && kind === "chart" && dataMode === "dataset" && chartX && chartY
      ? { type: chartType, x: chartX, y: chartY }
      : null;

  const datasetTableSpec: TableSpec | null = (() => {
    if (editingId || kind !== "table" || dataMode !== "dataset" || !dataset || !tableColumns.length)
      return null;
    const rows = (dataset.sample ?? dataset.preview)
      .slice(0, tableRows)
      .map((row) => tableColumns.map((c) => row[c] ?? null));
    return { columns: tableColumns, rows };
  })();

  /** The figure shown in the live preview, or null when nothing can be rendered yet. */
  const previewFigure: Figure | null = (() => {
    if (kind === "image") return null;
    const source =
      kind === "chart" && datasetChartSpec
        ? JSON.stringify(datasetChartSpec)
        : kind === "table" && datasetTableSpec
          ? JSON.stringify(datasetTableSpec)
          : draft?.source;
    if (!source) return null;
    return {
      id: "preview",
      kind: storageKind(kind),
      title: title || "Preview",
      caption,
      source,
      mime: null,
      createdAt: "",
      updatedAt: "",
    };
  })();

  async function generate() {
    if (kind === "image") return;
    setGenerating(true);
    setGenError(null);
    setError(null);
    try {
      const isEdit = Boolean(editingId && existingSource);
      const payload: Record<string, unknown> = { kind };
      if (kind === "diagram") {
        payload.input = isEdit ? "" : prompt.trim();
        payload.instruction = instruction.trim() || undefined;
      } else if (kind === "molecule") {
        payload.input = prompt.trim();
        payload.instruction = isEdit ? prompt.trim() || undefined : instruction.trim() || undefined;
      } else {
        payload.input = prompt.trim();
        payload.instruction = instruction.trim() || undefined;
      }
      if (isEdit) payload.existing = existingSource;
      const res = await fetch(`/api/projects/${project.id}/figures/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        kind?: StorageKind;
        source?: string;
        title?: string;
        caption?: string;
        engine?: string;
        error?: string;
      };
      if (!res.ok || !data.source) throw new Error(data.error ?? "Could not create the figure");
      setDraft({ source: data.source, engine: data.engine ?? "ai" });
      if (!title.trim() && data.title) setTitle(data.title);
      if (!caption.trim() && data.caption) setCaption(data.caption);
    } catch (e) {
      setGenError((e as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  async function generateEvidenceMap() {
    const graph = bundle.graph;
    if (!graph) return;
    const lines = ["flowchart LR"];
    const esc = (s: string) => s.replace(/["\[\]{}()]/g, " ").slice(0, 48);
    graph.themes.forEach((theme, i) => {
      lines.push(`  T${i}["${esc(theme.label)}"]`);
      theme.links.slice(0, 8).forEach((link) => {
        const paper = bundle.papers.find((p) => p.id === link.paperId);
        if (!paper) return;
        const pid = paper.id.replace(/[^a-zA-Z0-9]/g, "");
        lines.push(`  P${pid}["${esc(paper.title)} (${paper.year ?? "n.d."})"] --> T${i}`);
      });
    });
    const res = await fetch(`/api/projects/${project.id}/figures`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "mermaid",
        title: "Evidence map",
        caption: `${graph.themes.length} themes linked to their supporting papers.`,
        source: lines.join("\n"),
      }),
    });
    if (res.ok) onChanged();
  }

  function downloadSvg(figureId: string, title: string) {
    const holder = document.querySelector(`[data-figure-card="${figureId}"]`);
    const svg = holder?.querySelector("svg");
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGElement;
    if (!clone.getAttribute("xmlns")) clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], {
      type: "image/svg+xml",
    });
    triggerDownload(URL.createObjectURL(blob), `${slugify(title)}.svg`, true);
  }

  async function downloadPng(figureId: string, title: string) {
    const holder = document.querySelector(`[data-figure-card="${figureId}"]`);
    const svg = holder?.querySelector("svg");
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGElement;
    if (!clone.getAttribute("xmlns")) clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const box = svg.getBoundingClientRect();
    const width = Math.max(320, Math.round(box.width || 640));
    const height = Math.max(200, Math.round(box.height || 400));
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    const svgText = new XMLSerializer().serializeToString(clone);
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
    const img = new Image();
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve();
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.scale(2, 2);
      ctx.fillStyle = "#17161c";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
    }
    canvas.toBlob((blob) => {
      if (blob) triggerDownload(URL.createObjectURL(blob), `${slugify(title)}.png`, true);
    }, "image/png");
  }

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
        const usesDataset =
          !editingId && (kind === "chart" || kind === "table") && dataMode === "dataset";
        if (kind === "chart" && usesDataset && !datasetChartSpec)
          throw new Error("Pick an x and a y column.");
        if (kind === "table" && usesDataset && !datasetTableSpec)
          throw new Error("Pick at least one column to build the table.");
        if (!usesDataset && kind !== "image" && !draft?.source)
          throw new Error(
            `Create the ${kindLabel(storageKind(kind)).toLowerCase()} first, then add it to the project.`,
          );

        if (
          editingId &&
          (kind === "chart" || kind === "table") &&
          prompt !== editDataInitial &&
          draft?.engine === "existing"
        ) {
          throw new Error(`Click “${generateLabel}” to apply your data changes first.`);
        }

        const nextSource =
          kind === "image"
            ? undefined
            : kind === "chart" && usesDataset
              ? JSON.stringify(datasetChartSpec)
              : kind === "table" && usesDataset
                ? JSON.stringify(datasetTableSpec)
                : draft?.source;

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
              kind: storageKind(kind),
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
    const used = [bundle.review && "review", bundle.manuscript && "paper"].filter(
      (doc) => doc && embeddedIds(doc === "review" ? bundle.review?.markdown : bundle.manuscript?.markdown).includes(figureId),
    );
    const question = used.length
      ? `This figure is used in the ${used.join(" and the ")}. Delete it anyway? A placeholder will show where it was.`
      : "Delete this figure?";
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      await fetch(`/api/projects/${project.id}/figures/${figureId}`, { method: "DELETE" });
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  const hasDataset = Boolean(dataset && (dataset.sample?.length || dataset.preview.length));
  const usesDatasetMode = !editingId && (kind === "chart" || kind === "table") && dataMode === "dataset";
  const needsDraft = !usesDatasetMode && kind !== "image";
  const generateLabel =
    kind === "diagram"
      ? editingId
        ? "Update diagram"
        : "Create diagram"
      : kind === "molecule"
        ? editingId
          ? "Update structure"
          : "Create structure"
        : kind === "chart"
          ? editingId
            ? "Rebuild chart"
            : "Create chart"
          : editingId
            ? "Rebuild table"
            : "Create table";

  return (
    <div className="space-y-4">
      <Panel
        title="Figures & diagrams"
        subtitle="Diagrams, molecular structures, data charts and uploaded images — numbered in your manuscript"
        action={
          canEdit && !editorOpen ? (
            <div className="flex items-center gap-2">
              {bundle.graph && (
                <Button size="sm" variant="secondary" onClick={generateEvidenceMap}>
                  Evidence map
                </Button>
              )}
              <Button size="sm" onClick={() => openCreate("diagram")}>
                New figure
              </Button>
            </div>
          ) : undefined
        }
      >
        <Can role="editor">
          <div className="flex flex-wrap gap-2">
            {KINDS.map(([value, label]) => (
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
        </Can>
        <p className="mt-3 text-xs leading-5 text-muted">
          Describe what you want or paste your data, and the AI builds the figure for you — flowcharts,
          process and sequence diagrams, molecular structures and reactions, charts and tables from
          pasted numbers or text. You can also upload an image (PNG, JPEG, WebP, GIF or SVG up to 4 MB)
          such as a drawing exported from ChemDraw or PubChem. Figures can be downloaded as SVG or PNG.
        </p>
      </Panel>

      {editorOpen && (
        <Panel
          title={editingId ? "Edit figure" : `New ${kindLabel(storageKind(kind)).toLowerCase()}`}
          subtitle={
            editingId
              ? "Update the title, caption or content"
              : "Describe or paste what you want, create a preview, then add it to the project"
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
                {KINDS.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => switchKind(value)}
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

            {kind === "diagram" && (
              <div className="space-y-3">
                <label className="block">
                  <span className="label mb-1.5 block">
                    {editingId ? "Describe the change you want" : "Describe the diagram"}
                  </span>
                  <textarea
                    name="figure-prompt"
                    rows={5}
                    className={`${textarea} font-sans text-sm leading-6`}
                    value={editingId ? instruction : prompt}
                    onChange={(e) =>
                      editingId ? setInstruction(e.target.value) : setPrompt(e.target.value)
                    }
                    placeholder={
                      editingId
                        ? "e.g. Add a screening step after Search, or make the flow left to right. You can also paste new steps (A -> B -> C) to replace it."
                        : "e.g. A flowchart of my literature review process, or paste the steps one per line:\nQuestion -> Search papers -> Screen -> Synthesise -> Write review"
                    }
                  />
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" loading={generating} onClick={generate}>
                    {generateLabel}
                  </Button>
                  <span className="text-[11px] text-muted">
                    AI chooses the best diagram type and lays it out.
                  </span>
                </div>
                {genError && (
                  <p className="border border-ember/40 bg-ember/10 px-3 py-2 text-xs text-ember" role="alert">
                    {genError}
                  </p>
                )}
              </div>
            )}

            {kind === "molecule" && (
              <div className="space-y-3">
                <label className="block">
                  <span className="label mb-1.5 block">
                    {editingId ? "Describe the change or replacement" : "Compound, description or reaction"}
                  </span>
                  <textarea
                    name="figure-prompt"
                    rows={3}
                    className={`${textarea} font-sans text-sm leading-6`}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder={
                      editingId
                        ? "e.g. Replace with ibuprofen, or show the hydrolysis reaction of aspirin"
                        : "e.g. ibuprofen, 50-78-2 (CAS), a description like “the ester formed from salicylic acid and acetic acid”, or a reaction like “aspirin hydrolysis”"
                    }
                  />
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" loading={generating} onClick={generate}>
                    {generateLabel}
                  </Button>
                  <span className="text-[11px] text-muted">
                    Compound names are looked up on PubChem; descriptions and reactions are built with AI.
                  </span>
                </div>
                {genError && (
                  <p className="border border-ember/40 bg-ember/10 px-3 py-2 text-xs text-ember" role="alert">
                    {genError}
                  </p>
                )}
              </div>
            )}

            {(kind === "chart" || kind === "table") && (
              <div className="space-y-3">
                {!editingId && hasDataset && (
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        ["paste", "Paste data"],
                        ["dataset", `Use project dataset (${dataset!.filename})`],
                      ] as ["paste" | "dataset", string][]
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => {
                          setDataMode(value);
                          setDraft(null);
                          setGenError(null);
                        }}
                        className={`h-8 border px-2.5 text-xs transition-colors ${
                          dataMode === value
                            ? "border-pink bg-panel-2 text-fg"
                            : "border-line text-muted hover:text-fg"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}

                {usesDatasetMode ? (
                  kind === "chart" ? (
                    <div className="space-y-3">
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
                        {datasetChartSpec ? (
                          <ChartSvg spec={datasetChartSpec} rows={chartRows} />
                        ) : (
                          <p className="text-xs text-muted">Pick x and y columns to preview the chart.</p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <span className="label mb-1.5 block">Columns</span>
                        <div className="flex flex-wrap gap-2">
                          {allColumns.map((c) => {
                            const checked = tableColumns.includes(c);
                            return (
                              <label
                                key={c}
                                className="flex items-center gap-1.5 border border-line bg-panel-2 px-2 py-1 text-xs text-fg"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setTableColumns((cols) =>
                                      e.target.checked ? [...cols, c] : cols.filter((x) => x !== c),
                                    )
                                  }
                                />
                                {c}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                      <label className="block max-w-[200px]">
                        <span className="label mb-1.5 block">Rows (max 100)</span>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          className={input}
                          value={tableRows}
                          onChange={(e) =>
                            setTableRows(Math.max(1, Math.min(100, Number(e.target.value) || 1)))
                          }
                        />
                      </label>
                      <div className="rounded-[2px] border border-line bg-panel p-4">
                        {datasetTableSpec ? (
                          <FigureView
                            projectId={project.id}
                            dataset={dataset}
                            figure={{
                              id: "preview-table",
                              kind: "table",
                              title: title || "Preview",
                              caption,
                              source: JSON.stringify(datasetTableSpec),
                              mime: null,
                              createdAt: "",
                              updatedAt: "",
                            }}
                          />
                        ) : (
                          <p className="text-xs text-muted">Pick at least one column to preview the table.</p>
                        )}
                      </div>
                    </div>
                  )
                ) : (
                  <>
                    <label className="block">
                      <span className="label mb-1.5 block">
                        {kind === "chart"
                          ? editingId
                            ? "Data (edit and rebuild to update)"
                            : "Paste your data"
                          : editingId
                            ? "Table data (edit and rebuild to update)"
                            : "Paste your table"}
                      </span>
                      <textarea
                        name="figure-data"
                        rows={kind === "table" ? 6 : 7}
                        className={textarea}
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        placeholder={
                          kind === "chart"
                            ? "CSV, tab-separated (Excel / Google Sheets) or a Markdown table — first row is column names.\n\ne.g.\nYear,Accuracy\n2021,0.71\n2022,0.78\n2023,0.84"
                            : "CSV, tab-separated, a Markdown table, or a paragraph describing results.\n\ne.g.\nStudy,Year,Sample size,Outcome\nSmith et al.,2022,120,Improved"
                        }
                        spellCheck={false}
                      />
                    </label>
                    <label className="block">
                      <span className="label mb-1.5 block">Tell the AI what you want (optional)</span>
                      <input
                        name="figure-instruction"
                        className={input}
                        value={instruction}
                        onChange={(e) => setInstruction(e.target.value)}
                        placeholder={
                          kind === "chart"
                            ? "e.g. line chart of Accuracy by Year"
                            : "e.g. title it “Summary of included studies”"
                        }
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" size="sm" loading={generating} onClick={generate}>
                        {generateLabel}
                      </Button>
                      <span className="text-[11px] text-muted">
                        {editingId && prompt !== editDataInitial && draft?.engine === "existing"
                          ? "Data changed — click the button to rebuild the figure before saving."
                          : kind === "chart"
                            ? "AI picks the chart type and axes from your data; your numbers are used exactly as pasted."
                            : "Your pasted values are kept exactly; AI only helps when you give prose instead of rows."}
                      </span>
                    </div>
                    {genError && (
                      <p className="border border-ember/40 bg-ember/10 px-3 py-2 text-xs text-ember" role="alert">
                        {genError}
                      </p>
                    )}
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
                {editingId && (
                  <Tag tone="lilac">Image content cannot be replaced — delete and re-upload to change it.</Tag>
                )}
              </div>
            )}

            {previewFigure && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="label">Preview</span>
                  {draft?.engine && draft.engine !== "existing" && (
                    <span className="text-[11px] text-muted">
                      {draft.engine === "pubchem"
                        ? "Structure from PubChem"
                        : draft.engine === "llm"
                          ? "Created with AI"
                          : "Built from your input"}
                    </span>
                  )}
                </div>
                <div className="rounded-[2px] border border-line bg-panel p-4">
                  <FigureView projectId={project.id} dataset={dataset} figure={previewFigure} />
                </div>
              </div>
            )}

            {error && (
              <p className="border border-ember/40 bg-ember/10 px-3 py-2 text-xs text-ember" role="alert">
                {error}
              </p>
            )}

            <Button type="submit" loading={busy} disabled={needsDraft && !draft?.source}>
              {editingId ? "Save changes" : "Add figure"}
            </Button>
          </form>
        </Panel>
      )}

      {figures.length === 0 ? (
        <EmptyState
          title="No figures yet"
          description="Describe a diagram or paste data and let AI create the figure, or upload an image. Place them in the review or paper with the editor's Insert menu; they are numbered automatically."
        />
      ) : (
        <div className="space-y-4">
          {figures.map((figure) => (
            <Panel
              key={figure.id}
              title={figureHeading(labels.get(figure.id), figure.title)}
              subtitle={figure.caption || `${kindLabel(figure.kind)} · no caption`}
              action={
                <div className="flex items-center gap-2">
                  {bundle.manuscript && !labels.has(figure.id) && <Tag tone="outline">Not in the paper</Tag>}
                  <Tag tone="lilac">{kindLabel(figure.kind)}</Tag>
                  {figure.kind === "image" ? (
                    <a
                      href={`/api/projects/${project.id}/figures/${figure.id}/image`}
                      download={`${slugify(figure.title)}`}
                      className="text-xs text-muted hover:text-fg text-xs"
                    >
                      Download
                    </a>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => downloadSvg(figure.id, figure.title)}
                        className="text-xs text-muted hover:text-fg"
                      >
                        SVG
                      </button>
                      <button
                        type="button"
                        onClick={() => void downloadPng(figure.id, figure.title)}
                        className="text-xs text-muted hover:text-fg"
                      >
                        PNG
                      </button>
                    </>
                  )}
                  <Can role="editor">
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
                  </Can>
                </div>
              }
            >
              <div data-figure-card={figure.id}>
                <FigureView figure={figure} projectId={project.id} dataset={dataset} />
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
