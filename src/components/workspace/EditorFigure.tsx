"use client";

import { figureHeading } from "@/lib/embeds";
import type { DatasetAnalysis, Figure } from "@/lib/schemas";
import { FigureView } from "./FigureView";

/** An embedded figure inside the rich editor, with controls to move or remove it. */
export function EditorFigure({
  figure,
  title,
  label,
  projectId,
  dataset,
  onMove,
  onRemove,
}: {
  figure: Figure | undefined;
  title: string;
  label: string | undefined;
  projectId: string;
  dataset: DatasetAnalysis | null;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const name = figure?.title ?? title;
  const control = (text: string, hint: string, action: () => void) => (
    <button
      type="button"
      aria-label={`${hint}: ${name}`}
      title={hint}
      onMouseDown={(e) => e.preventDefault()}
      onClick={action}
      className="flex h-7 min-w-7 items-center justify-center border border-line bg-panel px-1.5 text-xs text-muted hover:border-pink hover:text-fg"
    >
      {text}
    </button>
  );
  return (
    <div className="my-4 select-none border border-line bg-panel-2/40 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-xs text-fg">{figureHeading(label, name)}</span>
        <span className="flex shrink-0 gap-1">
          {control("↑", "Move up", () => onMove(-1))}
          {control("↓", "Move down", () => onMove(1))}
          {control("×", "Remove from draft", onRemove)}
        </span>
      </div>
      {figure ? (
        <div className="max-h-80 overflow-auto">
          <FigureView figure={figure} projectId={projectId} dataset={dataset} />
        </div>
      ) : (
        <p className="text-xs text-ember">This figure was deleted. Remove it or insert another.</p>
      )}
    </div>
  );
}
