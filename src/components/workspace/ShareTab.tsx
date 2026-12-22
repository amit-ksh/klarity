"use client";

import { useEffect, useState } from "react";
import type { CommentTarget, ProjectBundle, SharePermission } from "@/lib/schemas";
import { Button, Panel, Tag } from "@/components/ui";
import { Can, useCan } from "./role";

const TARGETS: { value: CommentTarget; label: string }[] = [
  { value: "general", label: "General" },
  { value: "review", label: "Literature review" },
  { value: "manuscript", label: "Manuscript" },
  { value: "figure", label: "Figure" },
];

const PERMISSIONS: { value: SharePermission; label: string; hint: string }[] = [
  { value: "read", label: "Read only", hint: "View the review, manuscript, figures and comments." },
  {
    value: "comment",
    label: "Can comment",
    hint: "View, and comment on the review, manuscript or figures — or on any passage they select.",
  },
  {
    value: "edit",
    label: "Can edit draft",
    hint: "Co-author access: comment, and edit the manuscript draft in place.",
  },
];

function targetLabel(target: CommentTarget, targetId: string | null, bundle: ProjectBundle) {
  if (target === "figure") {
    const fig = bundle.figures.find((f) => f.id === targetId);
    return fig ? `Figure · ${fig.title}` : "Figure";
  }
  return TARGETS.find((t) => t.value === target)?.label ?? target;
}

export function ShareTab({
  bundle,
  onChanged,
}: {
  bundle: ProjectBundle;
  onChanged: () => void;
}) {
  const { project, shareLinks, comments, figures } = bundle;
  const canEdit = useCan("editor");
  const [origin, setOrigin] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [target, setTarget] = useState<CommentTarget>("general");
  const [figureId, setFigureId] = useState(figures[0]?.id ?? "");
  const [body, setBody] = useState("");
  const [newPermission, setNewPermission] = useState<SharePermission>("comment");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    if (target === "figure" && !figureId && figures[0]) setFigureId(figures[0].id);
  }, [target, figureId, figures]);

  async function call(key: string, url: string, init: RequestInit) {
    setBusy(key);
    setError(null);
    try {
      const res = await fetch(url, init);
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      onChanged();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  }

  const createLink = () =>
    call("create", `/api/projects/${project.id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permission: newPermission }),
    });

  const setPermission = (token: string, permission: SharePermission) =>
    call(`toggle-${token}`, `/api/projects/${project.id}/share`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, permission }),
    });

  const revoke = (token: string) => {
    if (!window.confirm("Revoke this share link? Anyone using it will lose access.")) return;
    return call(`revoke-${token}`, `/api/projects/${project.id}/share?token=${encodeURIComponent(token)}`, {
      method: "DELETE",
    });
  };

  async function copy(token: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(token);
      window.setTimeout(() => setCopied(null), 2_000);
    } catch {
      setCopied(null);
    }
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    const ok = await call("comment", `/api/projects/${project.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target,
        targetId: target === "figure" ? figureId || null : null,
        body: body.trim(),
      }),
    });
    if (ok) setBody("");
  }

  const deleteComment = (commentId: string) =>
    call(`del-${commentId}`, `/api/projects/${project.id}/comments/${commentId}`, {
      method: "DELETE",
    });

  return (
    <div className="space-y-4">
      {error && (
        <p className="border border-ember/40 bg-ember/10 px-4 py-2 text-sm text-ember" role="alert">
          {error}
        </p>
      )}

      <Can role="owner">
        <Panel
          title="Share links"
          subtitle="Public links to this project's review, manuscript, figures, evidence and comments"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="New link access"
                value={newPermission}
                onChange={(e) => setNewPermission(e.target.value as SharePermission)}
                className="h-8 border border-line bg-panel-2 px-2 text-xs text-fg"
              >
                {PERMISSIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
              <Button size="sm" onClick={createLink} loading={busy === "create"}>
                Create share link
              </Button>
            </div>
          }
        >
          <p className="mb-3 text-[11px] leading-4 text-muted">
            {PERMISSIONS.find((p) => p.value === newPermission)?.hint} People using a link do not need
            a Klarity account. Notes, memory, screening decisions and logs are never shared.
          </p>
          {shareLinks.length === 0 ? (
            <p className="text-xs leading-5 text-muted">
              No share links yet. Create one to give a collaborator, supervisor or reviewer access.
            </p>
          ) : (
            <ul className="space-y-3">
              {shareLinks.map((link) => {
                const url = `${origin}/share/${link.token}`;
                return (
                  <li key={link.token} className="space-y-2 border border-line bg-panel-2/40 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        readOnly
                        aria-label="Share link URL"
                        value={url}
                        onFocus={(e) => e.currentTarget.select()}
                        className="min-w-0 flex-1 border border-line bg-panel px-2 py-1.5 font-mono text-[11px] text-fg"
                      />
                      <Button size="sm" variant="secondary" onClick={() => copy(link.token, url)}>
                        {copied === link.token ? "Copied" : "Copy"}
                      </Button>
                      <a
                        href={`/share/${link.token}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center border border-line bg-panel-2 px-3 text-xs text-fg transition-colors hover:border-pink"
                      >
                        Open
                      </a>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => revoke(link.token)}
                        loading={busy === `revoke-${link.token}`}
                      >
                        Revoke
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                      <label className="flex items-center gap-2">
                        Access
                        <select
                          aria-label="Link access"
                          value={link.permission}
                          disabled={busy === `toggle-${link.token}`}
                          onChange={(e) => setPermission(link.token, e.target.value as SharePermission)}
                          className="h-7 border border-line bg-panel px-2 text-xs text-fg"
                        >
                          {PERMISSIONS.map((p) => (
                            <option key={p.value} value={p.value}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <span className="font-mono text-[11px]">
                        Created {new Date(link.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </Can>

      <Panel
        title="Comments"
        subtitle="Feedback from you and anyone you shared the project with"
        action={<Tag tone="outline">{comments.length}</Tag>}
      >
        <Can role="commenter">
          <form onSubmit={addComment} className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-muted" htmlFor="comment-target">
                On
              </label>
              <select
                id="comment-target"
                aria-label="Comment target"
                value={target}
                onChange={(e) => setTarget(e.target.value as CommentTarget)}
                className="h-8 border border-line bg-panel-2 px-2 text-xs text-fg"
              >
                {TARGETS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              {target === "figure" && (
                <select
                  aria-label="Figure"
                  value={figureId}
                  onChange={(e) => setFigureId(e.target.value)}
                  className="h-8 border border-line bg-panel-2 px-2 text-xs text-fg"
                >
                  {figures.length === 0 && <option value="">No figures yet</option>}
                  {figures.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <textarea
              aria-label="Comment"
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Leave a comment for your collaborators…"
              className="w-full border border-line bg-panel-2 p-3 text-sm leading-6 text-fg focus:border-pink focus:outline-none"
            />
            <Button size="sm" type="submit" loading={busy === "comment"} disabled={!body.trim()}>
              Add comment
            </Button>
          </form>
        </Can>

        {comments.length === 0 ? (
          <p className="mt-4 text-xs text-muted">No comments yet.</p>
        ) : (
          <ul className="mt-5 divide-y divide-line">
            {comments.map((c) => (
              <li key={c.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-medium text-fg">{c.authorName}</span>
                    {!c.authorId && <Tag tone="lilac">via share link</Tag>}
                    <Tag tone="outline">{targetLabel(c.target, c.targetId, bundle)}</Tag>
                    <span className="font-mono text-[11px] text-muted">
                      {new Date(c.createdAt).toLocaleString()}
                    </span>
                  </div>
                  {(canEdit || c.authorId === bundle.viewer?.userId) && (
                    <button
                      type="button"
                      onClick={() => deleteComment(c.id)}
                      disabled={busy === `del-${c.id}`}
                      className="text-[11px] text-muted hover:text-ember disabled:opacity-50"
                    >
                      delete
                    </button>
                  )}
                </div>
                {c.quote && (
                  <blockquote className="mt-2 border-l-2 border-pink/60 pl-2 text-xs italic leading-5 text-muted">
                    “{c.quote}”
                  </blockquote>
                )}
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-fg">{c.body}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
