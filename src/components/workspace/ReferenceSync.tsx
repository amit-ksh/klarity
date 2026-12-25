"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ProjectBundle, ReferenceProvider } from "@/lib/schemas";
import { Button, Panel } from "@/components/ui";
import type { SyncResult } from "@/lib/reference-sync";

const NAME: Record<ReferenceProvider, string> = { zotero: "Zotero", mendeley: "Mendeley" };
const selectClass = "h-8 border border-line bg-panel-2 px-2 text-xs text-fg";
const papers = (n: number) => `${n} paper${n === 1 ? "" : "s"}`;

function describe(r: SyncResult) {
  const parts = [
    r.imported && `added ${papers(r.imported)} here`,
    r.exported && `sent ${papers(r.exported)}`,
    r.failed && `${papers(r.failed)} could not be sent`,
  ].filter(Boolean);
  const text = parts.length ? parts.join(", ") : "everything was already up to date";
  return `Synced: ${text}.${r.remaining ? ` ${r.remaining} more to import; sync again to continue.` : ""}${r.overLimit ? ` ${papers(r.overLimit)} left out: the library is full on the Free plan.` : ""}`;
}

export function ReferenceSync({ bundle, onChanged }: { bundle: ProjectBundle; onChanged: () => void }) {
  const { project, referenceLink: link, viewer } = bundle;
  const base = `/api/projects/${project.id}/references`;
  const [connected, setConnected] = useState<ReferenceProvider[] | null>(null);
  const [provider, setProvider] = useState<ReferenceProvider | null>(null);
  const [collections, setCollections] = useState<{ id: string; name: string }[] | null>(null);
  const [collectionId, setCollectionId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (link) return;
    void fetch("/api/connections")
      .then((r) => r.json())
      .then((c: Record<ReferenceProvider, { connection: unknown }>) => {
        const list = (["zotero", "mendeley"] as const).filter((p) => c[p]?.connection);
        setConnected(list);
        setProvider(list[0] ?? null);
      })
      .catch(() => setConnected([]));
  }, [link]);

  useEffect(() => {
    if (!provider || link) return;
    let active = true;
    setCollections(null);
    void fetch(`/api/connections/${provider}/collections`)
      .then(async (r) => ({ ok: r.ok, data: await r.json() }))
      .then(({ ok, data }) => {
        if (!active) return;
        if (ok) {
          setCollections(data.collections);
          setCollectionId(data.collections[0]?.id ?? "");
        } else setError(data.error ?? "Could not load your collections.");
      })
      .catch(() => active && setError("Could not load your collections."));
    return () => {
      active = false;
    };
  }, [provider, link]);

  async function call<T>(id: string, url: string, init: RequestInit): Promise<T | null> {
    setBusy(id);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(url, init);
      const data = (await res.json().catch(() => ({}))) as T & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Something went wrong. Try again.");
      return data;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function sync() {
    const result = await call<SyncResult>("sync", `${base}/sync`, { method: "POST" });
    if (result) setMessage(describe(result));
    onChanged();
  }

  const mine = link?.userId === viewer?.userId;
  return (
    <Panel title="Zotero and Mendeley" subtitle="Papers are copied both ways. Nothing is ever deleted on either side.">
      {link ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs leading-5 text-muted">
            Linked to <span className="text-fg">{link.collectionName}</span> in {mine ? "your" : `${link.userName}'s`} {NAME[link.provider]}
            {link.lastSyncAt ? ` · last synced ${new Date(link.lastSyncAt).toLocaleString()}` : " · not synced yet"}
          </p>
          <div className="flex gap-2">
            {mine && (
              <Button size="sm" loading={busy === "sync"} onClick={sync}>
                Sync now
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              loading={busy === "unlink"}
              onClick={async () => {
                if (await call("unlink", base, { method: "DELETE" })) onChanged();
              }}
            >
              Unlink
            </Button>
          </div>
        </div>
      ) : connected && !connected.length ? (
        <p className="text-xs text-muted">
          <Link href="/settings" className="text-pink hover:underline">
            Connect Zotero or Mendeley in Settings
          </Link>{" "}
          to choose a collection.
        </p>
      ) : (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const saved = await call("link", base, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ provider, collectionId }),
            });
            if (saved) onChanged();
          }}
        >
          {connected && connected.length > 1 && (
            <select aria-label="Service" value={provider ?? ""} onChange={(e) => setProvider(e.target.value as ReferenceProvider)} className={selectClass}>
              {connected.map((p) => (
                <option key={p} value={p}>
                  {NAME[p]}
                </option>
              ))}
            </select>
          )}
          {collections && !collections.length ? (
            <p className="text-xs text-muted">
              You have no collections in {provider && NAME[provider]} yet. Create one there first.
            </p>
          ) : (
            <>
              <select
                aria-label="Collection"
                value={collectionId}
                disabled={!collections}
                onChange={(e) => setCollectionId(e.target.value)}
                className={selectClass}
              >
                {collections ? (
                  collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))
                ) : (
                  <option value="">Loading…</option>
                )}
              </select>
              <Button size="sm" type="submit" loading={busy === "link"} disabled={!collectionId}>
                Link collection
              </Button>
            </>
          )}
        </form>
      )}
      {message && (
        <p className="mt-2 text-xs text-mint" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="mt-2 text-xs text-ember" role="alert">
          {error}
        </p>
      )}
    </Panel>
  );
}
