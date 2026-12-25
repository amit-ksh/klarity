"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { diffDrafts, type DiffBlock } from "@/lib/diff";
import { parseEmbed } from "@/lib/embeds";
import type { DraftKind, DraftVersion } from "@/lib/schemas";
import { Button, Panel, Tag } from "@/components/ui";
import { useCan } from "./role";

export const SOURCE_LABEL: Record<DraftVersion["source"], string> = {
  edit: "edited",
  live: "edited live",
  share: "edited as a guest",
  ai: "generated",
  restore: "restored an earlier version",
  earlier: "earlier text",
};

/** Show embedded figures by title instead of their raw line. */
const readable = (markdown: string) =>
  markdown
    .split("\n")
    .map((line) => {
      const embed = parseEmbed(line);
      return embed ? `[Figure: ${embed.title || embed.id}]` : line;
    })
    .join("\n");

function DiffView({ blocks }: { blocks: DiffBlock[] }) {
  if (blocks.every((b) => b.kind === "same")) {
    return <p className="text-xs text-muted">This version is the same as the current draft.</p>;
  }
  return (
    <div className="space-y-2 text-xs leading-6" aria-label="Changes since this version">
      {blocks.map((block, i) => {
        if (block.kind === "same") {
          // Collapse each unchanged run into one line.
          if (blocks[i - 1]?.kind === "same") return null;
          let run = 1;
          while (blocks[i + run]?.kind === "same") run++;
          return (
            <p key={i} className="text-[11px] text-muted">
              … {run} unchanged paragraph{run === 1 ? "" : "s"}
            </p>
          );
        }
        return (
          <p key={i} className="whitespace-pre-wrap break-words border-l-2 border-line pl-3 text-fg">
            {block.parts.map((part, j) =>
              part.kind === "added" ? (
                <ins key={j} className="bg-mint/20 text-mint no-underline">
                  {part.text}
                </ins>
              ) : part.kind === "removed" ? (
                <del key={j} className="bg-ember/20 text-ember">
                  {part.text}
                </del>
              ) : (
                <span key={j}>{part.text}</span>
              ),
            )}
          </p>
        );
      })}
    </div>
  );
}

/** Versions of one draft: who changed it, what changed since, and a way back. */
export function HistoryPanel({
  projectId,
  doc,
  current,
  stamp,
  onRestored,
}: {
  projectId: string;
  doc: DraftKind;
  current: string;
  /** changes whenever the draft does, so the list reloads */
  stamp: string;
  onRestored: () => void;
}) {
  const canEdit = useCan("editor");
  const base = `/api/projects/${projectId}/versions`;
  const [versions, setVersions] = useState<DraftVersion[] | null>(null);
  const [open, setOpen] = useState<{ id: string; markdown: string } | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const request = useCallback(async <T,>(url: string, init?: RequestInit): Promise<T | null> => {
    setError(null);
    try {
      const res = await fetch(url, init);
      const data = (await res.json().catch(() => ({}))) as T & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      return data;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }, []);

  const load = useCallback(async () => {
    const data = await request<{ versions: DraftVersion[] }>(`${base}?doc=${doc}`);
    if (data) setVersions(data.versions);
  }, [request, base, doc]);
  useEffect(() => {
    void load();
  }, [load, stamp]);

  const blocks = useMemo(() => (open ? diffDrafts(readable(open.markdown), readable(current)) : []), [open, current]);

  async function toggle(version: DraftVersion) {
    if (open?.id === version.id) return setOpen(null);
    setBusy(version.id);
    const data = await request<{ markdown: string }>(`${base}/${version.id}`);
    if (data) {
      setOpen({ id: version.id, markdown: data.markdown });
      setName(version.label ?? "");
    }
    setBusy(null);
  }

  async function restore(id: string) {
    if (!window.confirm("Replace the current draft with this version? The current text stays in the history.")) return;
    setBusy("restore");
    if (await request(`${base}/${id}/restore`, { method: "POST" })) {
      setOpen(null);
      onRestored();
    }
    setBusy(null);
  }

  async function saveName(e: React.FormEvent, id: string) {
    e.preventDefault();
    setBusy("name");
    const saved = await request(`${base}/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: name }),
    });
    if (saved) await load();
    setBusy(null);
  }

  return (
    <Panel title="Version history" subtitle="Saves by one person within 5 minutes count as one version">
      {error && (
        <p className="mb-3 text-xs text-ember" role="alert">
          {error}
        </p>
      )}
      {!versions ? (
        !error && <p className="text-xs text-muted">Loading history…</p>
      ) : versions.length === 0 ? (
        <p className="text-xs text-muted">No versions yet. The next change to this draft starts the history.</p>
      ) : (
        <ul className="divide-y divide-line" aria-label="Versions">
          {versions.map((v, i) => (
            <li key={v.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-muted">
                  {v.label && <span className="mr-2 font-medium text-fg">{v.label}</span>}
                  <span className="text-fg">{v.authorName}</span>
                  {v.source !== "earlier" && ` ${SOURCE_LABEL[v.source]}`} · {new Date(v.updatedAt).toLocaleString()}
                </div>
                <div className="flex items-center gap-2">
                  {i === 0 && <Tag tone="mint">Current</Tag>}
                  <Button size="sm" variant="ghost" loading={busy === v.id} onClick={() => toggle(v)}>
                    {open?.id === v.id ? "Close" : i === 0 ? "Name" : "Compare"}
                  </Button>
                </div>
              </div>
              {open?.id === v.id && (
                <div className="mt-3 space-y-3 border border-line bg-panel-2/40 p-3">
                  {canEdit && (
                    <div className="flex flex-wrap items-center gap-2">
                      <form onSubmit={(e) => saveName(e, v.id)} className="flex flex-1 items-center gap-2">
                        <input
                          aria-label="Version name"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          maxLength={80}
                          placeholder="Name this version, e.g. Sent to advisor"
                          className="h-8 min-w-0 flex-1 border border-line bg-panel px-2 text-xs text-fg placeholder:text-muted focus:border-pink focus:outline-none"
                        />
                        <Button size="sm" variant="secondary" type="submit" loading={busy === "name"}>
                          Save name
                        </Button>
                      </form>
                      {i > 0 && (
                        <Button size="sm" loading={busy === "restore"} onClick={() => restore(v.id)}>
                          Restore
                        </Button>
                      )}
                    </div>
                  )}
                  {i > 0 && (
                    <>
                      <p className="text-[11px] text-muted">
                        Changes from this version to the current draft: <span className="text-mint">added</span>,{" "}
                        <span className="text-ember">removed</span>
                      </p>
                      <div className="max-h-[420px] overflow-y-auto">
                        <DiffView blocks={blocks} />
                      </div>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
