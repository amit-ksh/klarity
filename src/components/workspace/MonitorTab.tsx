"use client";

import type { ProjectBundle } from "@/lib/schemas";
import { Button, EmptyState, MetaRow, Panel, Tag } from "@/components/ui";
import { formatDateTime } from "./status";
import { Can } from "./role";

export function MonitorTab({
  bundle,
  onCheck,
  checking,
}: {
  bundle: ProjectBundle;
  onCheck: () => void;
  checking: boolean;
}) {
  const { monitor, papers } = bundle;
  const newIds = new Set(monitor?.newPaperIds ?? []);
  const newPapers = papers.filter((p) => newIds.has(p.id) || p.fromMonitor);

  if (!monitor) {
    return (
      <EmptyState
        title="Monitor not started"
        description="The monitor starts automatically after the review is written. It wakes on a schedule and searches for newer papers."
        action={
          <Can role="editor">
            <Button onClick={onCheck} loading={checking} variant="secondary" size="sm">
              Run a check now
            </Button>
          </Can>
        }
      />
    );
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[360px_1fr]">
      <Panel
        title="Research monitor"
        subtitle="Wakes on a schedule and searches for newer papers"
        action={<Tag tone={monitor.active ? "mint" : "lilac"}>{monitor.active ? "Active" : "Paused"}</Tag>}
      >
        <MetaRow
          items={[
            { label: "Interval", value: monitor.interval },
            { label: "Checks", value: monitor.checks },
          ]}
        />
        <dl className="mt-4 space-y-2 border-t border-line pt-3 text-xs">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Last checked</dt>
            <dd className="font-mono text-fg">{formatDateTime(monitor.lastCheckedAt)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Next check</dt>
            <dd className="font-mono text-fg">{formatDateTime(monitor.nextCheckAt)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">New papers</dt>
            <dd className="font-mono text-fg">{newPapers.length}</dd>
          </div>
        </dl>
        <Can role="editor">
          <Button onClick={onCheck} loading={checking} className="mt-4 w-full">
            Check now
          </Button>
        </Can>
      </Panel>

      <Panel
        title="New since last visit"
        subtitle="Papers added by the monitor"
        action={<Tag tone={newPapers.length ? "lilac" : "outline"}>{newPapers.length} new</Tag>}
      >
        {newPapers.length === 0 ? (
          <p className="text-sm text-muted">
            Nothing new yet. The monitor is watching the same research question with a date filter.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {newPapers.map((paper) => (
              <li key={paper.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Tag tone="lilac">New</Tag>
                  <Tag tone="outline">{paper.year ?? "n.d."}</Tag>
                </div>
                <p className="mt-1 text-sm font-medium leading-6 text-fg">{paper.title}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {paper.authors.slice(0, 3).join(", ")}
                  {paper.authors.length > 3 ? " et al." : ""} · {paper.venue ?? "unknown venue"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
