"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ChartSpec, DatasetAnalysis, Figure, TableSpec } from "@/lib/schemas";

/* ── Mermaid diagrams ─────────────────────────────────────────────── */

function MermaidDiagram({ source, print }: { source: string; print?: boolean }) {
  const reactId = useId();
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize(
          print
            ? {
                startOnLoad: false,
                theme: "neutral",
                securityLevel: "strict",
                fontFamily: "Arial, sans-serif",
                // HTML labels can't be drawn onto a canvas.
                htmlLabels: false,
                flowchart: { htmlLabels: false },
              }
            : {
          startOnLoad: false,
          htmlLabels: true,
          flowchart: { htmlLabels: true },
          theme: "dark",
          securityLevel: "strict",
          fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
          themeVariables: {
            background: "#17161c",
            primaryColor: "#201f27",
            primaryTextColor: "#f5f5f7",
            primaryBorderColor: "#ff3ea5",
            lineColor: "#8b8a96",
            secondaryColor: "#2c2b34",
            tertiaryColor: "#17161c",
            fontSize: "14px",
          },
        });
        const id = `mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}-${Date.now()}`;
        const { svg: rendered } = await mermaid.render(id, source);
        if (!cancelled) {
          setSvg(rendered);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) {
          setSvg(null);
          setError((e as Error).message || "Could not render the diagram.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [source, reactId, print]);

  if (error) {
    return (
      <p className="border border-ember/40 bg-ember/10 px-3 py-2 text-xs text-ember" role="alert">
        Diagram error: {error}
      </p>
    );
  }
  if (!svg) return <p className="text-xs text-muted">Rendering diagram…</p>;
  return (
    <div
      className="flex justify-center overflow-x-auto [&_svg]:h-auto [&_svg]:max-w-full"
      // Mermaid runs with securityLevel "strict", which sanitises the SVG.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/* ── Molecular structures (SMILES) ────────────────────────────────── */

function MoleculeSvg({ smiles, label, print }: { smiles: string; label: string; print?: boolean }) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    (async () => {
      try {
        const mod = await import("smiles-drawer");
        const SmilesDrawer = mod.default;
        if (cancelled || !svgRef.current) return;
        const drawer = new SmilesDrawer.SvgDrawer({
          width: 300,
          height: 220,
          padding: 16,
          bondThickness: 1.6,
          fontSizeLarge: 11,
          fontSizeSmall: 8,
          compactDrawing: false,
        });
        SmilesDrawer.parse(
          smiles,
          (tree) => {
            if (cancelled || !svgRef.current) return;
            try {
              drawer.draw(tree, svgRef.current, print ? "light" : "dark");
            } catch (e) {
              setError((e as Error).message || "Could not draw the molecule.");
            }
          },
          (e: Error) => {
            if (!cancelled) setError(e?.message || "Invalid SMILES string.");
          },
        );
      } catch (e) {
        if (!cancelled) setError((e as Error).message || "Could not load the molecule renderer.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [smiles, print]);

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="rounded-[2px] bg-panel-2 p-2">
        <svg
          ref={svgRef}
          className="h-[210px] w-full max-w-[300px]"
          role="img"
          aria-label={`Molecular structure ${label}`}
        />
      </div>
      {error ? (
        <p className="border border-ember/40 bg-ember/10 px-2 py-1 text-xs text-ember" role="alert">
          Molecule error: {error}
        </p>
      ) : null}
    </div>
  );
}

function MoleculeDiagram({ smiles, print }: { smiles: string; print?: boolean }) {
  // Reaction SMILES: reactants>>products (optional agents in the middle).
  if (smiles.includes(">>")) {
    const [left, right] = smiles.split(">>");
    const [reactants, agents] = left.split(">");
    const reactantParts = reactants.split(".").filter(Boolean);
    const productParts = right.split(".").filter(Boolean);
    return (
      <div className="flex flex-wrap items-center justify-center gap-3">
        <div className="flex flex-wrap items-center justify-center gap-2">
          {reactantParts.map((s, i) => (
            <MoleculeSvg key={`r-${i}`} smiles={s} label={s} print={print} />
          ))}
        </div>
        <div className="flex flex-col items-center text-muted">
          <span className="text-lg" aria-hidden>
            →
          </span>
          {agents ? <span className="max-w-[120px] truncate text-[10px]">{agents}</span> : null}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {productParts.map((s, i) => (
            <MoleculeSvg key={`p-${i}`} smiles={s} label={s} print={print} />
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="flex justify-center">
      <MoleculeSvg smiles={smiles} label={smiles} print={print} />
    </div>
  );
}

/* ── Tables from CSV ──────────────────────────────────────────────── */

function TableDiagram({ source }: { source: string }) {
  let spec: TableSpec | null = null;
  try {
    const parsed = JSON.parse(source) as TableSpec;
    if (parsed && Array.isArray(parsed.columns) && Array.isArray(parsed.rows)) spec = parsed;
  } catch {
    spec = null;
  }
  if (!spec) return <p className="text-xs text-ember">Table spec is invalid.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-left text-xs">
        <thead className="border-b border-line text-muted">
          <tr>
            {spec.columns.map((c) => (
              <th key={c} className="py-2 pr-3 font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {spec.rows.map((row, i) => (
            <tr key={i}>
              {spec!.columns.map((c, j) => (
                <td key={c} className="py-2 pr-3 font-mono text-muted">
                  {row[j] == null || row[j] === "" ? "—" : String(row[j])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── Charts from CSV datasets ─────────────────────────────────────── */

const W = 560;
const H = 300;
const M = { top: 18, right: 18, bottom: 46, left: 54 };
const SCREEN_INK = { mark: "#ff3ea5", text: "#8b8a96", grid: "#2c2b34" };
/** Dark marks and text that stay readable on white paper and in greyscale. */
const PRINT_INK = { mark: "#1f4e79", text: "#222222", grid: "#d9d9d9" };

type Row = Record<string, string | number | null>;

export function ChartSvg({
  spec,
  rows,
  print,
}: {
  spec: ChartSpec;
  rows: Row[];
  print?: boolean;
}) {
  const ink = print ? PRINT_INK : SCREEN_INK;
  const points = rows
    .map((row, index) => {
      const yRaw = row[spec.y];
      const xRaw = row[spec.x];
      const y = typeof yRaw === "number" ? yRaw : Number(yRaw);
      if (yRaw == null || !Number.isFinite(y)) return null;
      const xNum = typeof xRaw === "number" ? xRaw : Number(xRaw);
      return {
        index,
        xRaw,
        xNum: xRaw != null && Number.isFinite(xNum) ? xNum : null,
        y,
      };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .slice(0, 60);

  if (!points.length) {
    return (
      <p className="text-xs text-muted">
        No numeric data for {spec.y}. Upload a CSV dataset first or pick another column.
      </p>
    );
  }

  const ys = points.map((p) => p.y);
  const yMin = Math.min(...ys, 0);
  const yMax = Math.max(...ys, 0);
  const ySpan = yMax - yMin || 1;
  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const yPos = (v: number) => M.top + plotH - ((v - yMin) / ySpan) * plotH;

  const numericX = spec.type !== "bar" && points.every((p) => p.xNum != null);
  const xs = numericX ? points.map((p) => p.xNum as number) : points.map((p) => p.index);
  const xMin = numericX ? Math.min(...xs) : 0;
  const xMax = numericX ? Math.max(...xs) : Math.max(points.length - 1, 1);
  const xSpan = xMax - xMin || 1;
  const xPos = (v: number) => M.left + ((v - xMin) / xSpan) * plotW;

  const yTicks = 4;
  const ticks = Array.from({ length: yTicks + 1 }, (_, i) => yMin + (ySpan * i) / yTicks);

  const barSlot = plotW / points.length;

  // Name the categories, or mark the scale of a numeric axis. Skip names that would collide.
  const step = Math.ceil(points.length / 12);
  const short = (v: unknown, room: number) => {
    const text = String(v ?? "");
    const max = Math.max(4, Math.floor(room / 5.5));
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  };
  const xTicks = numericX
    ? Array.from({ length: 5 }, (_, i) => xMin + (xSpan * i) / 4).map((v) => ({
        at: xPos(v),
        text: Number.isInteger(v) ? String(v) : v.toFixed(1),
      }))
    : points
        .map((p, i) => ({
          at: spec.type === "bar" ? M.left + (i + 0.5) * barSlot : xPos(i),
          text: short(p.xRaw, barSlot * step),
        }))
        .filter((_, i) => i % step === 0);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-auto w-full max-w-full"
      role="img"
      aria-label={`${spec.type} chart of ${spec.y} by ${spec.x}`}
    >
      {ticks.map((t, i) => (
        <g key={`yt-${i}`}>
          <line x1={M.left} x2={W - M.right} y1={yPos(t)} y2={yPos(t)} stroke={ink.grid} strokeWidth="1" />
          <text x={M.left - 8} y={yPos(t) + 4} textAnchor="end" fontSize="10" fill={ink.text}>
            {Number.isInteger(t) ? t : t.toFixed(1)}
          </text>
        </g>
      ))}
      <line x1={M.left} x2={M.left} y1={M.top} y2={H - M.bottom} stroke={ink.text} strokeWidth="1" />
      <line x1={M.left} x2={W - M.right} y1={H - M.bottom} y2={H - M.bottom} stroke={ink.text} strokeWidth="1" />

      {spec.type === "bar" &&
        points.map((p, i) => {
          const y0 = yPos(0);
          const y1 = yPos(p.y);
          const barH = Math.abs(y1 - y0);
          const barW = Math.max(6, barSlot * 0.65);
          const x = M.left + i * barSlot + (barSlot - barW) / 2;
          return (
            <rect
              key={i}
              x={x}
              y={Math.min(y0, y1)}
              width={barW}
              height={barH}
              fill={ink.mark}
              opacity={0.85}
            />
          );
        })}

      {spec.type === "line" && (
        <polyline
          fill="none"
          stroke={ink.mark}
          strokeWidth="2"
          points={points
            .map((p, i) => `${xPos(numericX ? (p.xNum as number) : i)},${yPos(p.y)}`)
            .join(" ")}
        />
      )}
      {spec.type === "line" &&
        points.map((p, i) => (
          <circle
            key={i}
            cx={xPos(numericX ? (p.xNum as number) : i)}
            cy={yPos(p.y)}
            r="3"
            fill={ink.mark}
          />
        ))}

      {spec.type === "scatter" &&
        points.map((p, i) => (
          <circle
            key={i}
            cx={xPos(numericX ? (p.xNum as number) : i)}
            cy={yPos(p.y)}
            r="4"
            fill={ink.mark}
            opacity={0.85}
          />
        ))}

      {xTicks.map((t, i) => (
        <text key={`xt-${i}`} x={t.at} y={H - M.bottom + 15} textAnchor="middle" fontSize="10" fill={ink.text}>
          {t.text}
        </text>
      ))}

      <text x={M.left + plotW / 2} y={H - 10} textAnchor="middle" fontSize="11" fill={ink.text}>
        {spec.x}
      </text>
      <text
        x={14}
        y={M.top + plotH / 2}
        textAnchor="middle"
        fontSize="11"
        fill={ink.text}
        transform={`rotate(-90 14 ${M.top + plotH / 2})`}
      >
        {spec.y}
      </text>
    </svg>
  );
}

function ChartDiagram({
  source,
  dataset,
  print,
}: {
  source: string;
  dataset: DatasetAnalysis | null;
  print?: boolean;
}) {
  let spec: ChartSpec | null = null;
  try {
    const parsed = JSON.parse(source) as ChartSpec;
    if (parsed && parsed.type && parsed.x && parsed.y) spec = parsed;
  } catch {
    spec = null;
  }
  if (!spec) return <p className="text-xs text-ember">Chart spec is invalid.</p>;
  const rows = (spec.rows?.length
    ? spec.rows
    : dataset
      ? (dataset.sample ?? dataset.preview)
      : []) as Row[];
  if (!rows.length) {
    return (
      <p className="text-xs text-muted">
        Paste data in the figure editor or add a dataset in the Data tab to render this chart.
      </p>
    );
  }
  return <ChartSvg spec={spec} rows={rows} print={print} />;
}

/* ── Public figure renderer ───────────────────────────────────────── */

export function FigureView({
  figure,
  projectId,
  dataset,
  imageBase,
  print,
}: {
  figure: Figure;
  projectId: string;
  dataset?: DatasetAnalysis | null;
  /** Override the base path for image figures (used by the public share view). */
  imageBase?: string;
  /** Draw for white paper instead of the dark workspace. */
  print?: boolean;
}) {
  if (figure.kind === "mermaid") return <MermaidDiagram source={figure.source} print={print} />;
  if (figure.kind === "molecule") return <MoleculeDiagram smiles={figure.source} print={print} />;
  if (figure.kind === "chart") {
    return <ChartDiagram source={figure.source} dataset={dataset ?? null} print={print} />;
  }
  if (figure.kind === "table") return <TableDiagram source={figure.source} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`${imageBase ?? `/api/projects/${projectId}`}/figures/${figure.id}/image`}
      alt={figure.caption || figure.title}
      className="mx-auto max-h-[420px] w-auto max-w-full rounded-[2px] bg-panel-2 object-contain"
    />
  );
}
