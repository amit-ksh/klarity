"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { MemberRole, ProjectBundle, ProjectInvite } from "@/lib/schemas";
import { Button, Panel, Tag } from "@/components/ui";
import { ActivityPanel } from "./ActivityPanel";

const ROLES: { value: MemberRole; label: string; hint: string }[] = [
  { value: "viewer", label: "Viewer", hint: "Can read everything, export and ask Dash." },
  { value: "commenter", label: "Commenter", hint: "Can also comment and annotate papers." },
  { value: "editor", label: "Editor", hint: "Can also screen papers, edit drafts and run the pipeline." },
];
const selectClass = "h-8 border border-line bg-panel-2 px-2 text-xs text-fg";

export function TeamTab({ bundle, onChanged }: { bundle: ProjectBundle; onChanged: () => void }) {
  const router = useRouter();
  const { project, members, viewer, assignments } = bundle;
  const isOwner = viewer?.role === "owner";
  const base = `/api/projects/${project.id}`;
  const [invites, setInvites] = useState<ProjectInvite[]>([]);
  const [role, setRole] = useState<MemberRole>("editor");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const loadInvites = useCallback(async () => {
    if (!isOwner) return;
    const res = await fetch(`${base}/invites`).catch(() => null);
    if (res?.ok) setInvites(((await res.json()) as { invites: ProjectInvite[] }).invites);
  }, [base, isOwner]);
  // Reload when someone joins, because that uses up their invite.
  useEffect(() => {
    void loadInvites();
  }, [loadInvites, members.length]);

  async function call(key: string, url: string, method: string, body?: unknown) {
    setBusy(key);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    if (await call("invite", `${base}/invites`, "POST", { role, label })) {
      setLabel("");
      await loadInvites();
      onChanged();
    }
  }

  async function copy(token: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/invite/${token}`);
      setCopied(token);
      window.setTimeout(() => setCopied(null), 2_000);
    } catch {
      setError("Could not copy the link. Select it and copy it by hand.");
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <p className="border border-ember/40 bg-ember/10 px-4 py-2 text-sm text-ember" role="alert">
          {error}
        </p>
      )}

      <Panel
        title="Team"
        subtitle="People who work on this project with their own account"
        action={<Tag tone="outline">{members.length}</Tag>}
      >
        <ul className="divide-y divide-line" aria-label="Team members">
          {members.map((m) => {
            const you = m.userId === viewer?.userId;
            const assigned = assignments.filter((a) => a.userId === m.userId).length;
            return (
              <li key={m.userId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm text-fg">
                    {m.name}
                    {you && <span className="text-muted"> (you)</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {m.email && m.email !== m.name ? `${m.email} · ` : ""}
                    {assigned} paper{assigned === 1 ? "" : "s"} assigned
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {isOwner && m.role !== "owner" ? (
                    <select
                      aria-label={`Role for ${m.name}`}
                      value={m.role}
                      disabled={busy === m.userId}
                      onChange={async (e) => {
                        const next = { role: e.target.value };
                        if (await call(m.userId, `${base}/members/${encodeURIComponent(m.userId)}`, "PATCH", next))
                          onChanged();
                      }}
                      className={selectClass}
                    >
                      {ROLES.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Tag tone={m.role === "owner" ? "pink" : "outline"}>{m.role}</Tag>
                  )}
                  {m.role !== "owner" && (isOwner || you) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={busy === m.userId}
                      onClick={async () => {
                        const question = you
                          ? "Leave this project? You will need a new invite to come back."
                          : `Remove ${m.name}? They lose access straight away.`;
                        if (!window.confirm(question)) return;
                        if (!(await call(m.userId, `${base}/members/${encodeURIComponent(m.userId)}`, "DELETE")))
                          return;
                        if (you) router.push("/projects");
                        else onChanged();
                      }}
                    >
                      {you ? "Leave" : "Remove"}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>

      {isOwner && (
        <Panel title="Invite someone" subtitle="Creates a link that works once and expires after 14 days">
          <form onSubmit={invite} className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-1">
              <span className="label mb-1.5 block">Who is it for? (optional)</span>
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={120}
                placeholder="e.g. Second reviewer"
                className="h-8 w-full border border-line bg-panel-2 px-2 text-xs text-fg placeholder:text-muted focus:border-pink focus:outline-none"
              />
            </label>
            <label>
              <span className="label mb-1.5 block">Role</span>
              <select
                aria-label="Invite role"
                value={role}
                onChange={(e) => setRole(e.target.value as MemberRole)}
                className={selectClass}
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <Button size="sm" type="submit" loading={busy === "invite"}>
              Create invite link
            </Button>
          </form>
          <p className="mt-2 text-[11px] leading-4 text-muted">
            {ROLES.find((r) => r.value === role)?.hint} Send the link yourself, and only to that person:
            whoever opens it first, and signs in, joins the project.
          </p>
          {invites.length > 0 && (
            <ul className="mt-4 divide-y divide-line border-t border-line" aria-label="Open invites">
              {invites.map((i) => (
                <li key={i.token} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                  <span className="text-fg">
                    {i.label || "Invite"} <Tag tone="outline">{i.role}</Tag>
                    <span className="ml-2 text-muted">
                      expires {new Date(i.expiresAt).toLocaleDateString()}
                    </span>
                  </span>
                  <span className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => copy(i.token)}>
                      {copied === i.token ? "Copied" : "Copy link"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={busy === i.token}
                      onClick={async () => {
                        if (await call(i.token, `${base}/invites?token=${encodeURIComponent(i.token)}`, "DELETE"))
                          await loadInvites();
                      }}
                    >
                      Revoke
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      <ActivityPanel bundle={bundle} />
    </div>
  );
}
