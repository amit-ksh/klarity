"use client";

import { Button } from "@/components/ui";

export function DraftConflictNotice({
  onKeepMine,
  onLoadTheirs,
  saving,
}: {
  onKeepMine: () => void;
  onLoadTheirs: () => void;
  saving: boolean;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-2 border border-acid/40 bg-acid/10 px-3 py-2 text-xs text-fg"
      role="alert"
    >
      <span className="flex-1">
        Someone else saved a newer version while you were editing. If you save yours, theirs stays in the
        version history. If you load theirs, your unsaved changes are lost.
      </span>
      <Button size="sm" variant="secondary" onClick={onKeepMine} loading={saving}>
        Save mine
      </Button>
      <Button size="sm" variant="ghost" onClick={onLoadTheirs} disabled={saving}>
        Load theirs
      </Button>
    </div>
  );
}
