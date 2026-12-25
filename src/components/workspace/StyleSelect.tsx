"use client";

import { useState } from "react";
import { CITATION_STYLES, STYLES } from "@/lib/citation-style";
import type { Project } from "@/lib/schemas";
import { useCan } from "./role";

/** The project's citation style. It changes how the review and paper are shown and exported, not their text. */
export function StyleSelect({ project, onChanged }: { project: Project; onChanged: () => void }) {
  const canEdit = useCan("editor");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(value: string) {
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ citationStyle: value || null }),
    }).catch(() => null);
    if (res?.ok) onChanged();
    else setError("Could not change the style. Try again.");
    setSaving(false);
  }

  return (
    <label className="flex flex-wrap items-center gap-2 text-xs text-muted">
      Citation style
      <select
        aria-label="Citation style"
        value={project.citationStyle ?? ""}
        disabled={!canEdit || saving}
        onChange={(e) => change(e.target.value)}
        className="h-8 border border-line bg-panel-2 px-2 text-xs text-fg disabled:opacity-60"
      >
        <option value="">Numbered, as written</option>
        {CITATION_STYLES.map((s) => (
          <option key={s} value={s}>
            {STYLES[s].label}
          </option>
        ))}
      </select>
      {error && (
        <span className="text-ember" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}
