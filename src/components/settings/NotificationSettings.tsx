"use client";

import { useEffect, useState } from "react";
import type { NotifyPrefs } from "@/lib/schemas";
import { Panel, Tag } from "@/components/ui";

type State = {
  prefs: NotifyPrefs;
  email: { enabled: boolean; address: string | null; verified: boolean };
  digest: boolean;
};
const OPTIONS: { key: keyof NotifyPrefs; label: string }[] = [
  { key: "mention", label: "Someone mentions me" },
  { key: "reply", label: "Someone replies in a thread I'm in" },
  { key: "comment", label: "Someone comments on a project I own" },
  { key: "assigned", label: "A paper is assigned to me" },
  { key: "papers", label: "The research monitor finds new papers" },
  { key: "digest", label: "A weekly summary, on Mondays" },
];

export function NotificationSettings() {
  const [state, setState] = useState<State | null>(null);
  const [note, setNote] = useState<"saved" | "error" | null>(null);

  useEffect(() => {
    void fetch("/api/notifications/preferences")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then(setState)
      .catch(() => setNote("error"));
  }, []);

  async function toggle(key: keyof NotifyPrefs) {
    if (!state) return;
    const before = state;
    const prefs = { ...state.prefs, [key]: !state.prefs[key] };
    setState({ ...state, prefs });
    const res = await fetch("/api/notifications/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(prefs),
    }).catch(() => null);
    if (!res?.ok) setState(before);
    setNote(res?.ok ? "saved" : "error");
  }

  return (
    <Panel
      title="Email notifications"
      subtitle="Everything also appears under Notifications in the sidebar"
      className="mt-4"
      action={note === "saved" ? <Tag tone="mint">Saved</Tag> : undefined}
    >
      {note === "error" && (
        <p className="mb-3 text-xs text-ember" role="alert">
          Could not load or save your settings. Try again.
        </p>
      )}
      {state && !state.email.enabled && (
        <p className="mb-3 text-xs leading-5 text-muted">
          Email isn&apos;t set up on this deployment yet. Your choices are saved for when it is.
        </p>
      )}
      {state?.email.enabled && !state.email.verified && (
        <p className="mb-3 text-xs leading-5 text-acid">
          Confirm your email address first. Until then, notifications only appear in the app.
        </p>
      )}
      {state && (
        <ul className="space-y-2">
          {OPTIONS.filter((o) => o.key !== "digest" || state.digest).map((o) => (
            <li key={o.key}>
              <label className="flex items-center gap-2 text-sm text-fg">
                <input
                  type="checkbox"
                  checked={state.prefs[o.key]}
                  onChange={() => void toggle(o.key)}
                  className="h-4 w-4 accent-pink"
                />
                {o.label}
              </label>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
