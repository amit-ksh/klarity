"use client";

import { useState } from "react";
import type { DatasetAnalysis, DraftKind, Figure } from "@/lib/schemas";
import { Button } from "@/components/ui";
import { RichDraftEditor } from "./RichDraftEditor";
import { useLiveDraft, type LiveStatus } from "./useLiveDraft";

const STATUS: Record<LiveStatus, string> = {
  connecting: "Opening the shared draft…",
  saved: "Saved",
  saving: "Saving…",
  offline: "Offline. Your changes are kept here and sent when the connection returns.",
  stopped: "Live editing stopped",
};

/** The draft editor for projects with a team: everyone types in the same text. */
export function LiveEditor({
  projectId,
  kind,
  ariaLabel,
  figures,
  dataset,
  onFigureAdded,
  onDone,
}: {
  projectId: string;
  kind: DraftKind;
  ariaLabel: string;
  figures: Figure[];
  dataset: DatasetAnalysis | null;
  onFigureAdded: () => void;
  onDone: () => void;
}) {
  const live = useLiveDraft(projectId, kind);
  const [closing, setClosing] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(live.value ?? "").catch(() => null);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border border-line bg-panel-2/40 px-3 py-2 text-xs">
        <p className="text-muted" role="status">
          <span className={live.status === "offline" || live.status === "stopped" ? "text-acid" : "text-mint"}>●</span>{" "}
          {STATUS[live.status]}
          {live.people.length > 0 && (
            <span className="ml-2 text-fg">
              {live.people.join(", ")} {live.people.length === 1 ? "is" : "are"} here
            </span>
          )}
        </p>
        <Button
          size="sm"
          loading={closing}
          onClick={async () => {
            if (live.status === "stopped") return onDone();
            setClosing(true);
            const sent = await live.finish();
            setClosing(false);
            if (sent) onDone();
          }}
        >
          Done
        </Button>
      </div>
      {live.error && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-ember" role="alert">
          {live.error}. Copy your text before closing, in case the last changes were not saved.
          <Button size="sm" variant="ghost" onClick={copy}>
            Copy text
          </Button>
        </p>
      )}
      {live.value !== null && (
        <RichDraftEditor
          value={live.value}
          onChange={live.type}
          ariaLabel={ariaLabel}
          projectId={projectId}
          figures={figures}
          dataset={dataset}
          onFigureAdded={onFigureAdded}
          live={live}
        />
      )}
    </div>
  );
}
