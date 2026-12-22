"use client";

import { useCallback, useMemo } from "react";
import { figureHeading, numberEmbeds } from "@/lib/embeds";
import type { DatasetAnalysis, Figure } from "@/lib/schemas";
import { FigureView } from "./FigureView";

/**
 * Renders the figures embedded in a draft. Pass the result to `<Markdown renderFigure>`.
 * `numberFrom` is the whole draft when only a part of it is being rendered.
 */
export function useEmbeddedFigures({
  numberFrom,
  figures,
  projectId,
  dataset,
  imageBase,
}: {
  numberFrom: string | null | undefined;
  figures: Figure[];
  projectId: string;
  dataset?: DatasetAnalysis | null;
  imageBase?: string;
}) {
  const labels = useMemo(() => numberEmbeds(numberFrom, figures), [numberFrom, figures]);
  const renderFigure = useCallback(
    (id: string, title: string) => {
      const figure = figures.find((f) => f.id === id);
      if (!figure) {
        return (
          <p className="border border-dashed border-ember/50 px-3 py-2 text-xs text-ember">
            {title ? `“${title}” was deleted.` : "This figure was deleted."} Remove it from the draft or insert
            another.
          </p>
        );
      }
      const caption = (
        <figcaption className="text-center text-xs leading-5 text-muted">
          <span className="font-medium text-fg">{figureHeading(labels.get(id), figure.title)}</span>
          {figure.caption ? ` — ${figure.caption}` : ""}
        </figcaption>
      );
      return (
        <figure className="my-6 space-y-2" data-embedded-figure={id}>
          {figure.kind === "table" && caption}
          <div className="rounded-[2px] border border-line bg-panel-2/40 p-4">
            <FigureView figure={figure} projectId={projectId} dataset={dataset} imageBase={imageBase} />
          </div>
          {figure.kind !== "table" && caption}
        </figure>
      );
    },
    [figures, labels, projectId, dataset, imageBase],
  );
  return { labels, renderFigure };
}
