"use client";

import { useEffect, useRef, useState } from "react";
import type { Figure, TableSpec } from "@/lib/schemas";
import { Button } from "@/components/ui";

const KIND: Record<Figure["kind"], string> = {
  mermaid: "Diagram",
  molecule: "Molecule",
  chart: "Chart",
  table: "Table",
  image: "Image",
};
const field =
  "h-8 w-full border border-line bg-panel-2 px-2 text-xs text-fg placeholder:text-muted focus:border-pink focus:outline-none";
const MAX_COLS = 12;
const MAX_ROWS = 100;

async function created(res: Response): Promise<Figure> {
  const data = (await res.json().catch(() => ({}))) as { figure?: Figure; error?: string };
  if (!res.ok || !data.figure) throw new Error(data.error ?? "Could not add it. Try again.");
  return data.figure;
}

export async function uploadImage(projectId: string, file: File): Promise<Figure> {
  const form = new FormData();
  // Screenshots pasted from the clipboard are all called image.png.
  const name = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  form.set("title", !name || name.toLowerCase() === "image" ? "Pasted image" : name.slice(0, 120));
  form.set("file", file);
  return created(await fetch(`/api/projects/${projectId}/figures/upload`, { method: "POST", body: form }));
}

function TableBuilder({ projectId, onCreated }: { projectId: string; onCreated: (f: Figure) => void }) {
  const [title, setTitle] = useState("");
  // The first row is the header.
  const [cells, setCells] = useState<string[][]>([
    ["", "", ""],
    ["", "", ""],
    ["", "", ""],
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cols = cells[0].length;

  const set = (r: number, c: number, value: string) =>
    setCells((prev) => prev.map((row, i) => (i === r ? row.map((v, j) => (j === c ? value : v)) : row)));

  /** Cells copied from Excel or Google Sheets arrive as tab-separated rows. */
  function paste(e: React.ClipboardEvent, r: number, c: number) {
    const text = e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n").replace(/\n$/, "");
    if (!/[\t\n]/.test(text)) return;
    e.preventDefault();
    const block = text.split("\n").map((line) => line.split("\t"));
    setCells((prev) => {
      const width = Math.min(MAX_COLS, Math.max(cols, c + Math.max(...block.map((b) => b.length))));
      const height = Math.min(MAX_ROWS + 1, Math.max(prev.length, r + block.length));
      return Array.from({ length: height }, (_, i) =>
        Array.from({ length: width }, (_, j) => block[i - r]?.[j - c] ?? prev[i]?.[j] ?? ""),
      );
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    setError(null);
    try {
      // Leave out columns nobody filled in.
      const used = cells[0].map((_, c) => cells.some((row) => row[c].trim()));
      const [header, ...rows] = cells.map((row) => row.filter((_, c) => used[c]).map((v) => v.trim()));
      const seen = new Set<string>();
      const columns = header.map((name, i) => {
        let unique = name || `Column ${i + 1}`;
        for (let n = 2; seen.has(unique); n++) unique = `${name || `Column ${i + 1}`} ${n}`;
        seen.add(unique);
        return unique;
      });
      const spec: TableSpec = {
        columns,
        rows: rows
          .filter((row) => row.some(Boolean))
          .map((row) => row.map((v) => (v === "" ? null : /^-?\d+(\.\d+)?$/.test(v) && String(Number(v)) === v ? Number(v) : v))),
      };
      if (!spec.rows.length) throw new Error("Fill in at least one row below the header.");
      onCreated(
        await created(
          await fetch(`/api/projects/${projectId}/figures`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: "table", title: title.trim() || "Table", source: JSON.stringify(spec) }),
          }),
        ),
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <input
        aria-label="Table title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={120}
        placeholder="Table title"
        className={field}
      />
      <div className="max-h-52 overflow-auto border border-line">
        <table className="w-full text-xs">
          <tbody>
            {cells.map((row, r) => (
              <tr key={r}>
                {row.map((value, c) => (
                  <td key={c} className="min-w-24 border border-line p-0">
                    <input
                      aria-label={r === 0 ? `Column ${c + 1} name` : `Row ${r}, column ${c + 1}`}
                      value={value}
                      onChange={(e) => set(r, c, e.target.value)}
                      onPaste={(e) => paste(e, r, c)}
                      placeholder={r === 0 ? `Column ${c + 1}` : ""}
                      className={`h-7 w-full bg-transparent px-1.5 text-fg placeholder:text-muted focus:bg-panel-2 focus:outline-none ${r === 0 ? "font-medium" : ""}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button size="sm" variant="ghost" disabled={cells.length > MAX_ROWS} onClick={() => setCells((p) => [...p, p[0].map(() => "")])}>
          + Row
        </Button>
        <Button size="sm" variant="ghost" disabled={cols >= MAX_COLS} onClick={() => setCells((p) => p.map((row) => [...row, ""]))}>
          + Column
        </Button>
        <Button size="sm" type="submit" loading={busy} className="ml-auto">
          Insert table
        </Button>
      </div>
      <p className="text-[11px] text-muted">You can paste cells from Excel or Google Sheets.</p>
      {error && (
        <p className="text-xs text-ember" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** Insert an existing figure, an uploaded image or a new table at the cursor. */
export function InsertMenu({
  projectId,
  figures,
  onInsert,
  onUpload,
}: {
  projectId: string;
  figures: Figure[];
  onInsert: (figure: Figure) => void;
  onUpload: (file: File) => void;
}) {
  const [open, setOpen] = useState(false);
  const [table, setTable] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const done = (figure: Figure) => {
    setOpen(false);
    setTable(false);
    onInsert(figure);
  };

  return (
    <div className="relative" ref={root}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className="flex h-7 items-center gap-1 bg-pink px-2 text-[11px] font-medium text-ink hover:bg-pink/90"
      >
        + Insert
      </button>
      <input
        ref={picker}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
        aria-label="Upload an image into the draft"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          setOpen(false);
          if (file) onUpload(file);
        }}
      />
      {open && (
        <div
          role="dialog"
          aria-label="Insert into draft"
          className="fixed inset-x-3 bottom-3 z-40 max-h-[80vh] space-y-3 overflow-y-auto sm:absolute sm:inset-x-auto sm:bottom-auto sm:left-0 sm:top-full sm:z-20 sm:mt-1 sm:w-88 border border-line bg-panel p-3 shadow-xl"
        >
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => picker.current?.click()}>
              Upload image
            </Button>
            <Button size="sm" variant="secondary" aria-expanded={table} onClick={() => setTable((v) => !v)}>
              New table
            </Button>
          </div>
          {table && <TableBuilder projectId={projectId} onCreated={done} />}
          {!table && (
            <div>
              <p className="label mb-1">From the Figures tab</p>
              {figures.length === 0 ? (
                <p className="text-xs leading-5 text-muted">
                  Nothing there yet. Make diagrams, charts and molecules in the Figures tab, then insert them here.
                </p>
              ) : (
                <ul className="max-h-56 divide-y divide-line overflow-y-auto border border-line">
                  {figures.map((f) => (
                    <li key={f.id}>
                      <button
                        type="button"
                        onClick={() => done(f)}
                        className="flex w-full items-center justify-between gap-2 px-2 py-2 text-left text-xs text-fg hover:bg-panel-2"
                      >
                        <span className="min-w-0 truncate">{f.title}</span>
                        <span className="shrink-0 text-muted">{KIND[f.kind]}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
