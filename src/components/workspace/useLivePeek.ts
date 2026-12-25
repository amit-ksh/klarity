"use client";

import { useEffect, useRef, useState } from "react";
import type { DraftKind, LivePeer } from "@/lib/schemas";

/** While reading: who is editing this draft, and a reload when it has changed. */
export function useLivePeek(projectId: string, kind: DraftKind, enabled: boolean, onChanged: () => void) {
  const [names, setNames] = useState<string[]>([]);
  const changed = useRef(onChanged);
  changed.current = onChanged;
  useEffect(() => {
    if (!enabled) {
      setNames([]);
      return;
    }
    let stamp: string | null = null;
    const look = async () => {
      if (document.hidden) return;
      const res = await fetch(`/api/projects/${projectId}/live/${kind}`).catch(() => null);
      if (!res?.ok) return;
      const data = (await res.json()) as { peers: LivePeer[]; stamp: string | null };
      setNames([...new Set(data.peers.map((p) => p.name))]);
      if (stamp !== null && data.stamp !== stamp) changed.current();
      stamp = data.stamp;
    };
    void look();
    const timer = window.setInterval(look, 5_000);
    return () => window.clearInterval(timer);
  }, [projectId, kind, enabled]);
  return names;
}
