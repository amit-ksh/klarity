"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button, Panel, Tag, buttonStyles } from "@/components/ui";

type Service = { available: boolean; connection: { account: string; connectedAt: string } | null };
type Connections = { zotero: Service; mendeley: Service };

export function ReferenceManagers() {
  const outcome = useSearchParams().get("mendeley");
  const [state, setState] = useState<Connections | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(outcome === "failed" ? "Mendeley sign-in didn't finish. Try again." : null);

  const load = useCallback(async () => {
    const res = await fetch("/api/connections").catch(() => null);
    if (res?.ok) setState((await res.json()) as Connections);
    else setError("Could not load your connections. Reload the page.");
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function call(id: string, url: string, init: RequestInit) {
    setBusy(id);
    setError(null);
    const res = await fetch(url, init).catch(() => null);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as { error?: string } | null;
      setError(data?.error ?? "Something went wrong. Try again.");
    }
    await load();
    setBusy(null);
    return Boolean(res?.ok);
  }

  const row = (name: "zotero" | "mendeley", label: string, connect: React.ReactNode) => {
    const service = state?.[name];
    return (
      <li className="py-3 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-fg">
            {label} {service?.connection && <Tag tone="mint">Connected · {service.connection.account}</Tag>}
          </p>
          {service?.connection && (
            <Button size="sm" variant="ghost" loading={busy === name} onClick={() => call(name, `/api/connections/${name}`, { method: "DELETE" })}>
              Disconnect
            </Button>
          )}
        </div>
        {service && !service.connection && (service.available ? connect : <p className="mt-1 text-xs text-muted">Not set up on this deployment.</p>)}
      </li>
    );
  };

  return (
    <Panel title="Reference managers" subtitle="Keep project libraries in step with your collections" className="mt-4">
      {error && (
        <p className="mb-3 text-xs text-ember" role="alert">
          {error}
        </p>
      )}
      <ul className="divide-y divide-line">
        {row(
          "zotero",
          "Zotero",
          <form
            className="mt-2 space-y-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await call("zotero", "/api/connections/zotero", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ key }),
              });
              if (ok) setKey("");
            }}
          >
            <p className="text-xs leading-5 text-muted">
              <a href="https://www.zotero.org/settings/keys/new" target="_blank" rel="noreferrer" className="text-pink hover:underline">
                Create a private key at Zotero
              </a>{" "}
              with library access and write access, then paste it here. It is stored encrypted.
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                autoComplete="off"
                aria-label="Zotero key"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                className="h-8 min-w-0 flex-1 border border-line bg-panel-2 px-2 text-xs text-fg focus:border-pink focus:outline-none"
              />
              <Button size="sm" type="submit" loading={busy === "zotero"} disabled={!key.trim()}>
                Connect
              </Button>
            </div>
          </form>,
        )}
        {row(
          "mendeley",
          "Mendeley",
          <a href="/api/connections/mendeley/start" className={buttonStyles({ size: "sm", className: "mt-2" })}>
            Sign in to Mendeley
          </a>,
        )}
      </ul>
    </Panel>
  );
}
