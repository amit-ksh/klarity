"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useAuthUser } from "@/components/auth/AuthProvider";
import { Button, Panel, buttonStyles } from "@/components/ui";
import type { AuditEntry, AuditEvent } from "@/lib/audit";
import { clearProfile } from "@/lib/profile";

const EVENT: Record<AuditEvent, string> = {
  "project.created": "Project started",
  "project.deleted": "Project deleted",
  "project.exported": "Draft exported",
  "share.created": "Share link created",
  "share.changed": "Share link access changed",
  "share.revoked": "Share link revoked",
  "invite.created": "Invite created",
  "invite.revoked": "Invite revoked",
  "member.joined": "Someone joined a project",
  "member.role": "Team role changed",
  "member.removed": "Someone left or was removed",
  "plan.changed": "Plan updated",
  "account.exported": "Data downloaded",
  "account.deleted": "Account deleted",
};
const CONFIRM = "delete my account";

function Activity() {
  const { data, isError } = useQuery({
    queryKey: ["account-activity"],
    queryFn: async () => {
      const res = await fetch("/api/account/activity");
      if (!res.ok) throw new Error();
      return ((await res.json()) as { activity: AuditEntry[] }).activity;
    },
  });
  if (isError) return <p className="mt-3 text-xs text-ember">Could not load the activity.</p>;
  if (!data) return <p className="mt-3 text-xs text-muted">Loading…</p>;
  if (!data.length) return <p className="mt-3 text-xs text-muted">Nothing yet.</p>;
  return (
    <ul className="mt-3 max-h-64 divide-y divide-line overflow-y-auto border border-line" aria-label="Security activity" tabIndex={0}>
      {data.map((entry) => (
        <li key={entry.at + entry.event} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-xs">
          <span className="text-fg">
            {EVENT[entry.event] ?? entry.event}
            {Object.values(entry.detail).some((v) => typeof v === "string" && v.length < 20) && (
              <span className="text-muted"> · {Object.values(entry.detail).filter((v) => String(v).length < 20).join(", ")}</span>
            )}
          </span>
          <time dateTime={entry.at} className="text-muted">
            {new Date(entry.at).toLocaleString()}
          </time>
        </li>
      ))}
    </ul>
  );
}

/** Download, activity and deletion: what privacy law gives people, in one place. */
export function YourData() {
  const { signOut } = useAuthUser();
  const [showActivity, setShowActivity] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: confirm.trim().toLowerCase() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not delete the account. Try again.");
      clearProfile();
      await signOut().catch(() => undefined);
      window.location.href = "/";
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Panel title="Your data" subtitle="Download it, see what happened to it, or delete it" className="mt-4">
      <p className="text-sm leading-6 text-muted">
        The download holds your projects with papers, drafts, versions, PDF text and images, plus your settings,
        notifications and comments. Analytics is anonymous and never includes research text.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <a href="/api/account/export" download className={buttonStyles({ variant: "secondary", size: "sm" })}>
          Download my data
        </a>
        <Button size="sm" variant="ghost" aria-expanded={showActivity} onClick={() => setShowActivity((v) => !v)}>
          {showActivity ? "Hide activity" : "Show security activity"}
        </Button>
        {!deleting && (
          <Button size="sm" variant="danger" onClick={() => setDeleting(true)}>
            Delete account
          </Button>
        )}
      </div>
      {showActivity && <Activity />}
      {deleting && (
        <form onSubmit={remove} className="mt-4 space-y-3 border border-ember/40 p-4">
          <p className="text-sm leading-6 text-fg">
            This deletes your sign-in and every project you own, also for the people you share them with. It can&apos;t be
            undone. In other people&apos;s projects your comments stay, without your name. Invoices are kept, as tax law
            requires.
          </p>
          <label htmlFor="delete-confirm" className="block text-xs text-muted">
            Type <span className="text-fg">{CONFIRM}</span> to confirm
          </label>
          <input
            id="delete-confirm"
            autoComplete="off"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="h-10 w-full border border-line bg-panel-2 px-3 text-sm text-fg focus:border-pink focus:outline-none"
          />
          {error && (
            <p className="text-xs text-ember" role="alert">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button size="sm" variant="danger" type="submit" loading={busy} disabled={confirm.trim().toLowerCase() !== CONFIRM}>
              Delete everything
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDeleting(false)}>
              Keep my account
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}
