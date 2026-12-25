"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import * as Y from "yjs";
import { fromBase64, spliceText, textOf, toBase64 } from "@/lib/live-text";
import type { DraftKind, LivePeer } from "@/lib/schemas";

type Reply = { update: string | null; seq: number; peers: LivePeer[]; saved: boolean; error?: string };
export type LiveStatus = "connecting" | "saved" | "saving" | "offline" | "stopped";

/**
 * Edit a draft together with others. Typing goes into a local Yjs document at once and is
 * exchanged with the server about once a second. When a request fails, what was typed
 * stays queued and is sent with the next one.
 */
export function useLiveDraft(projectId: string, kind: DraftKind) {
  const [value, setValue] = useState<string | null>(null);
  /** goes up when the text changed for any reason other than typing here */
  const [revision, setRevision] = useState(0);
  const [peers, setPeers] = useState<{ name: string; index: number }[]>([]);
  const [people, setPeople] = useState<string[]>([]);
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const [error, setError] = useState<string | null>(null);

  const live = useRef<ReturnType<typeof create> | null>(null);
  /** reads the cursor's position in the Markdown when a request is about to go out */
  const cursorIndex = useRef<() => number | null>(() => null);

  function create() {
    const doc = new Y.Doc();
    const text = textOf(doc);
    return {
      doc,
      text,
      undo: new Y.UndoManager(text, { trackedOrigins: new Set(["typing"]) }),
      clientId: crypto.randomUUID(),
      queue: [] as Uint8Array[],
      known: null as number | null,
      ready: false,
      stopped: false,
      failures: 0,
      company: false,
      /** held back while an input method is composing a character */
      paused: false,
      saved: false,
      held: [] as Uint8Array[],
      timer: 0,
      running: null as Promise<boolean> | null,
    };
  }

  const sync = useCallback(
    async (leaving = false): Promise<boolean> => {
      const s = live.current;
      if (!s || s.stopped) return true;
      const sending = s.queue.splice(0);
      const index = cursorIndex.current();
      const cursor =
        index === null || !s.ready ? null : JSON.stringify(Y.createRelativePositionFromTypeIndex(s.text, Math.min(index, s.text.length)));
      try {
        const res = await fetch(`/api/projects/${projectId}/live/${kind}`, {
          method: "POST",
          // Requests go one at a time, so one that never returns would hold up all the others.
          signal: AbortSignal.timeout(20_000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId: s.clientId,
            update: sending.length ? toBase64(Y.mergeUpdates(sending)) : null,
            vector: toBase64(Y.encodeStateVector(s.doc)),
            known: s.known,
            cursor,
            leaving,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as Reply;
        if ([400, 403, 404, 413].includes(res.status)) {
          // Trying again won't help. The text stays on screen so that it can be copied.
          s.stopped = true;
          setError(data.error ?? "Live editing stopped");
          setStatus("stopped");
          return false;
        }
        if (!res.ok) throw new Error(data.error);
        if (data.update) {
          if (s.paused) s.held.push(fromBase64(data.update));
          else Y.applyUpdate(s.doc, fromBase64(data.update), "remote");
        }
        // Held-back text hasn't been taken in yet, so it still counts as unknown.
        if (!s.paused) s.known = data.seq;
        s.failures = 0;
        s.company = data.peers.length > 0;
        s.saved = data.saved;
        if (!s.ready) {
          s.ready = true;
          setValue(s.text.toString());
          setRevision((r) => r + 1);
        }
        setPeople([...new Set(data.peers.map((p) => p.name))]);
        setPeers(
          data.peers.flatMap((p) => {
            try {
              const at = p.cursor && Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(JSON.parse(p.cursor)), s.doc);
              return at ? [{ name: p.name, index: at.index }] : [];
            } catch {
              return [];
            }
          }),
        );
        setStatus(s.queue.length || !data.saved ? "saving" : "saved");
        return true;
      } catch {
        s.queue.unshift(...sending);
        s.failures++;
        setStatus("offline");
        return false;
      }
    },
    [projectId, kind],
  );

  /** One request at a time, so replies are taken in order. */
  const run = useCallback(
    (leaving = false) => {
      const s = live.current;
      if (!s) return Promise.resolve(true);
      const turn = (s.running ?? Promise.resolve(true)).then(() => sync(leaving));
      s.running = turn;
      return turn;
    },
    [sync],
  );

  useEffect(() => {
    const s = create();
    live.current = s;
    s.doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin !== "remote") {
        s.queue.push(update);
        setStatus((now) => (now === "offline" ? now : "saving"));
      }
      if (!s.ready) return;
      const next = s.text.toString();
      if (origin === "typing") {
        setValue(next);
        return;
      }
      // Put it on the page right now. Typing is read back from the page, so a keystroke
      // that came before this change was shown would look like a request to delete it.
      flushSync(() => {
        setValue(next);
        setRevision((r) => r + 1);
      });
    });
    const loop = async () => {
      await run();
      if (live.current !== s || s.stopped) return;
      const wait = s.failures ? Math.min(10_000, 1_000 * 2 ** s.failures) : document.hidden ? 8_000 : s.company || s.queue.length ? 1_000 : 2_000;
      s.timer = window.setTimeout(loop, wait);
    };
    void loop();

    const warn = (e: BeforeUnloadEvent) => {
      if (s.queue.length && !s.stopped) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.clearTimeout(s.timer);
      window.removeEventListener("beforeunload", warn);
      if (!s.stopped) void run(true).finally(() => s.doc.destroy());
    };
    // One session per mounted editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, kind]);

  return {
    value,
    revision,
    peers,
    people,
    status,
    error,
    cursorIndex,
    type: useCallback((next: string) => {
      const s = live.current;
      if (s?.ready) s.doc.transact(() => spliceText(s.text, next), "typing");
    }, []),
    undo: useCallback(() => live.current?.undo.undo(), []),
    redo: useCallback(() => live.current?.undo.redo(), []),
    pause: useCallback((paused: boolean) => {
      const s = live.current;
      if (!s) return;
      s.paused = paused;
      if (!paused) for (const update of s.held.splice(0)) Y.applyUpdate(s.doc, update, "remote");
    }, []),
    /** Send everything and wait until it is in the draft. false when it could not be sent. */
    finish: useCallback(async () => {
      const s = live.current;
      if (!s) return true;
      window.clearTimeout(s.timer);
      let sent = await run(true);
      // An empty page is never saved over the draft, so there is nothing to wait for.
      for (let i = 0; i < 8 && sent && !s.saved && s.text.toString().trim(); i++) sent = await run(true);
      if (sent) s.stopped = true;
      else s.timer = window.setTimeout(function again() {
        void run().then(() => (s.stopped ? 0 : (s.timer = window.setTimeout(again, 3_000))));
      }, 3_000);
      return sent;
    }, [run]),
  };
}
