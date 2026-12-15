"use client";

import type { ProjectBundle } from "@/lib/schemas";
import { EmptyState, Panel, Tag } from "@/components/ui";

const levelColor: Record<string, string> = {
  info: "bg-muted",
  success: "bg-mint",
  warn: "bg-acid",
  error: "bg-ember",
};

export function PipelineTab({ bundle }: { bundle: ProjectBundle }) {
  const log = [...bundle.log].reverse();

  return (
    <Panel
      title="Pipeline trace"
      subtitle={`runtime ${bundle.project.runtime} · ${log.length} events`}
      action={<Tag tone="outline">{bundle.project.status}</Tag>}
    >
      {log.length === 0 ? (
        <EmptyState
          title="No trace yet"
          description="Workflow steps appear here as the pipeline runs."
          className="border-0 bg-transparent py-8"
        />
      ) : (
        <ol className="space-y-2">
          {log.map((entry, i) => (
            <li
              key={`${entry.at}-${i}`}
              className="flex items-start gap-3 border border-line bg-panel-2 px-3 py-2"
            >
              <span
                aria-hidden
                className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${levelColor[entry.level] ?? "bg-muted"}`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] text-fg">{entry.step}</span>
                  {entry.primitive && <Tag tone="outline">{entry.primitive}</Tag>}
                  <span className="ml-auto font-mono text-[10px] text-muted">
                    {new Date(entry.at).toLocaleTimeString()}
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-5 text-muted">{entry.message}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
