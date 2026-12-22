"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Notification } from "@/lib/schemas";

type Inbox = { notifications: Notification[] };

/** Bell in the sidebar: unread count, and the inbox in a panel beside it. */
export function Notifications({ collapsed }: { collapsed: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const { data, isError } = useQuery({
    queryKey: ["notifications"],
    queryFn: async (): Promise<Inbox> => {
      const res = await fetch("/api/notifications");
      if (!res.ok) throw new Error("Could not load notifications");
      return res.json();
    },
    refetchInterval: 60_000,
  });
  const items = data?.notifications ?? [];
  const unread = items.filter((n) => !n.readAt).length;

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  async function read(ids: string[] | "all") {
    const at = new Date().toISOString();
    qc.setQueryData<Inbox>(["notifications"], (old) =>
      old && { notifications: old.notifications.map((n) => (ids === "all" || ids.includes(n.id) ? { ...n, readAt: n.readAt ?? at } : n)) },
    );
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    }).catch(() => null);
    void qc.invalidateQueries({ queryKey: ["notifications"] });
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        title="Notifications"
        className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs text-ink/65 transition-colors hover:bg-ink/5 hover:text-ink"
      >
        <span aria-hidden className="relative flex h-7 w-7 shrink-0 items-center justify-center">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z" />
            <path d="M10 20a2.2 2.2 0 0 0 4 0" />
          </svg>
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-pink px-1 text-[9px] font-bold text-ink">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </span>
        <span className={collapsed ? "hidden" : "hidden lg:block"}>Notifications</span>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed bottom-4 left-[calc(var(--klarity-rail-w)+0.5rem)] z-50 flex max-h-[70vh] w-[min(22rem,calc(100vw-var(--klarity-rail-w)-1rem))] flex-col border border-ink/15 bg-paper text-ink shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-ink/10 px-3 py-2">
            <p className="text-sm font-medium">Notifications</p>
            {unread > 0 && (
              <button type="button" onClick={() => void read("all")} className="text-[11px] text-ink/60 hover:text-ink">
                Mark all as read
              </button>
            )}
          </div>
          {isError && !data ? (
            <p className="p-3 text-xs text-ink/60">Could not load notifications. They will be retried shortly.</p>
          ) : items.length === 0 ? (
            <p className="p-3 text-xs leading-5 text-ink/60">
              Nothing yet. Mentions, replies, assigned papers and new papers from the monitor show up here.
            </p>
          ) : (
            <ul className="divide-y divide-ink/10 overflow-y-auto">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (!n.readAt) void read([n.id]);
                      router.push(`/projects/${n.projectId}?tab=${n.tab}`);
                    }}
                    className={clsx("block w-full px-3 py-2.5 text-left hover:bg-ink/5", !n.readAt && "border-l-2 border-pink")}
                  >
                    <span className={clsx("block text-xs", !n.readAt && "font-medium")}>{n.text}</span>
                    {n.detail && <span className="mt-0.5 line-clamp-2 block text-[11px] leading-4 text-ink/60">{n.detail}</span>}
                    <span className="mt-1 block truncate text-[10px] text-ink/45">
                      {n.projectTitle} · {new Date(n.at).toLocaleString()}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
