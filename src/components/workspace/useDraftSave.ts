"use client";

import { useState } from "react";
import { draftStamp, type DraftKind } from "@/lib/schemas";

type Draft = { markdown: string; editedAt?: string; createdAt?: string; writtenAt?: string };

/** Editing state for a draft, including what to do when someone else saved first. */
export function useDraftSave(projectId: string, doc: DraftKind, onChanged: () => void) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [baseVersion, setBaseVersion] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** the newer draft someone else saved while this one was open */
  const [theirs, setTheirs] = useState<Draft | null>(null);

  function open(from: Draft) {
    setDraft(from.markdown);
    setBaseVersion(draftStamp(from));
    setTheirs(null);
    setError(null);
    setEditing(true);
  }

  async function save(base = baseVersion) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/${doc}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdown: draft, baseVersion: base }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; current?: Draft };
      if (res.status === 409 && data.current) {
        setTheirs(data.current);
        onChanged(); // the page behind the editor is out of date too
        return;
      }
      if (!res.ok) throw new Error(data.error ?? "Could not save the draft");
      setTheirs(null);
      setEditing(false);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return {
    editing,
    draft,
    setDraft,
    saving,
    error,
    theirs,
    open,
    close: () => setEditing(false),
    save: () => save(),
    /** Save over the version they know about; a third, even newer save still conflicts. */
    keepMine: () => theirs && save(draftStamp(theirs)),
    loadTheirs: () => theirs && open(theirs),
  };
}
