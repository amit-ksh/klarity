"use client";

import { useState } from "react";
import type { ProjectBundle } from "@/lib/schemas";
import { Button, EmptyState, MetaRow, Panel, Tag, type TagTone } from "@/components/ui";
import { Can } from "./role";

const kindTone: Record<"note" | "hypothesis" | "decision", TagTone> = {
  note: "neutral",
  hypothesis: "lilac",
  decision: "acid",
};

export function MemoryTab({
  bundle,
  onNote,
  noting,
}: {
  bundle: ProjectBundle;
  onNote: (input: { text: string; kind: "note" | "hypothesis" | "decision"; paperId: string | null }) => void;
  noting: boolean;
}) {
  const { memory, notes, papers } = bundle;
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"note" | "hypothesis" | "decision">("note");
  const [paperId, setPaperId] = useState("");

  const inputClass =
    "w-full border border-line bg-panel-2 px-3 text-sm text-fg placeholder:text-muted focus:border-pink focus:outline-none";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || noting) return;
    onNote({ text: trimmed, kind, paperId: paperId || null });
    setText("");
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[1fr_360px]">
      <div className="space-y-4">
        <Panel title="Research memory" subtitle="Notes, hypotheses and decisions, AI-digested" className="h-fit!">
          {memory ? (
            <>
              <p className="text-sm leading-6 text-fg">{memory.summary}</p>
              <div className="mt-4">
                <MetaRow
                  items={[
                    { label: "Entries", value: memory.noteCount },
                    { label: "Engine", value: memory.engine },
                    { label: "Updated", value: new Date(memory.updatedAt).toLocaleTimeString() },
                  ]}
                />
              </div>
              {memory.openQuestions.length > 0 && (
                <div className="mt-4 border-t border-line pt-3">
                  <p className="label mb-1.5">Open questions</p>
                  <ul className="ml-4 list-disc space-y-1 text-sm leading-6 text-muted">
                    {memory.openQuestions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
              {memory.linkedPaperIds.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                  <span className="label mr-1">Linked</span>
                  {memory.linkedPaperIds.map((id) => (
                    <Tag key={id} tone="outline">
                      {id}
                    </Tag>
                  ))}
                </div>
              )}
            </>
          ) : (
            <EmptyState
              title="Memory is empty"
              description="Add a note, hypothesis or decision. The digest updates automatically."
              className="border-0 bg-transparent py-8"
            />
          )}
        </Panel>

        <Panel title="Entries" subtitle={`${notes.length} notes`} className="h-fit!">
          {notes.length === 0 ? (
            <p className="text-sm text-muted">No entries yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {notes.map((note) => (
                <li key={note.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <Tag tone={kindTone[note.kind]}>{note.kind}</Tag>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-6 text-fg">{note.text}</p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {new Date(note.createdAt).toLocaleString()}
                      {note.paperId ? ` · ${note.paperId}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Can role="editor">
        <Panel title="Add entry" subtitle="Digested after a short debounce" className="h-fit! self-start">
          <form onSubmit={submit} className="space-y-3">
            <div>
              <label htmlFor="note-kind" className="label mb-1.5 block">
                Kind
              </label>
              <select
                id="note-kind"
                className={`${inputClass} h-9`}
                value={kind}
                onChange={(e) => setKind(e.target.value as typeof kind)}
              >
                <option value="note">Note</option>
                <option value="hypothesis">Hypothesis</option>
                <option value="decision">Decision</option>
              </select>
            </div>
            <div>
              <label htmlFor="note-text" className="label mb-1.5 block">
                Entry
              </label>
              <textarea
                id="note-text"
                className={`${inputClass} resize-y py-2.5`}
                rows={5}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Hypothesis: microglial activation precedes barrier disruption…"
                maxLength={4000}
                required
              />
            </div>
            <div>
              <label htmlFor="note-paper" className="label mb-1.5 block">
                Link a paper (optional)
              </label>
              <select
                id="note-paper"
                className={`${inputClass} h-9`}
                value={paperId}
                onChange={(e) => setPaperId(e.target.value)}
              >
                <option value="">No paper</option>
                {papers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title.slice(0, 60)}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" loading={noting} className="w-full" disabled={!text.trim()}>
              Save entry
            </Button>
          </form>
        </Panel>
      </Can>
    </div>
  );
}
