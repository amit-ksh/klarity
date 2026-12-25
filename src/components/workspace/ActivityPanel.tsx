"use client";

import { useEffect, useState } from "react";
import type { DraftVersion, ProjectBundle } from "@/lib/schemas";
import { Panel } from "@/components/ui";
import { SOURCE_LABEL } from "./HistoryPanel";

const LIMIT = 30;

/** Who edited or commented, newest first. */
export function ActivityPanel({ bundle }: { bundle: ProjectBundle }) {
  const { project, comments, review, manuscript } = bundle;
  const [versions, setVersions] = useState<DraftVersion[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch(`/api/projects/${project.id}/versions`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("failed"))))
      .then((d: { versions: DraftVersion[] }) => {
        if (!active) return;
        setVersions(d.versions);
        setFailed(false);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [project.id, review?.editedAt, review?.writtenAt, manuscript?.editedAt, manuscript?.createdAt]);

  const items = [
    ...versions
      .filter((v) => v.source !== "earlier")
      .map((v) => ({
        id: v.id,
        at: v.updatedAt,
        who: v.authorName,
        what: v.source === "restore" ? `restored an earlier ${v.doc}` : `${SOURCE_LABEL[v.source]} · ${v.doc}`,
      })),
    ...comments.map((c) => ({
      id: c.id,
      at: c.createdAt,
      who: c.authorName,
      what: `${c.parentId ? "replied" : "commented"}: “${c.body.length > 90 ? `${c.body.slice(0, 90)}…` : c.body}”`,
    })),
    ...comments
      .filter((c) => c.resolvedAt)
      .map((c) => ({
        id: `${c.id}-resolved`,
        at: c.resolvedAt!,
        who: c.resolvedBy ?? "Someone",
        what: `resolved ${c.authorName}'s comment`,
      })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <Panel title="Activity" subtitle="Draft edits and comments, newest first">
      {failed && (
        <p className="mb-2 text-xs text-ember" role="alert">
          Could not load draft edits. Comments are still shown.
        </p>
      )}
      {items.length === 0 ? (
        <p className="text-xs text-muted">Nothing yet. Edits and comments will appear here.</p>
      ) : (
        <ul className="divide-y divide-line" aria-label="Activity">
          {items.slice(0, LIMIT).map((i) => (
            <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-xs">
              <span className="min-w-0 break-words text-muted">
                <span className="text-fg">{i.who}</span> {i.what}
              </span>
              <span className="font-mono text-[11px] text-muted">{new Date(i.at).toLocaleString()}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
