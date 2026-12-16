"use client";

import Link from "next/link";
import { useState } from "react";
import type { SharedComment, SharedProject } from "@/lib/schemas";
import { Button, Logo, Markdown, MetaRow, Panel, Tag } from "@/components/ui";
import { FigureView } from "@/components/workspace/FigureView";

/** Deterministic formatting so server and browser render identical text (no hydration mismatch). */
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });

export function SharedProjectView({
  token,
  project,
}: {
  token: string;
  project: SharedProject;
}) {
  const [comments, setComments] = useState<SharedComment[]>(project.comments);
  const [manuscript, setManuscript] = useState(project.manuscript);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { review, figures, graph, gaps, papers, dataset, integrity } = project;
  const permission = project.share.permission;
  const canComment = permission !== "read" && project.share.allowComments;
  const canEdit = permission === "edit";
  const permissionLabel =
    permission === "edit" ? "Can edit draft" : permission === "comment" ? "Can comment" : "Read only";
  const integrityByPaper = new Map(integrity.map((r) => [r.paperId, r]));
  const retracted = integrity.filter((r) => r.retracted || r.parody);

  async function saveManuscript(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/share/${token}/manuscript`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdown: draft }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        manuscript?: NonNullable<SharedProject["manuscript"]>;
        error?: string;
      };
      if (!res.ok || !data.manuscript) {
        throw new Error(data.error ?? "Could not save the draft");
      }
      setManuscript(data.manuscript);
      setEditing(false);
    } catch (err) {
      setSaveError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !body.trim()) {
      setError("Add your name and a comment.");
      return;
    }
    setPosting(true);
    try {
      const res = await fetch(`/api/share/${token}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          authorName: name.trim(),
          body: body.trim(),
          target: "general",
          targetId: null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        comment?: SharedComment;
        error?: string;
      };
      if (!res.ok || !data.comment) throw new Error(data.error ?? "Could not post the comment");
      setComments((prev) => [...prev, data.comment as SharedComment]);
      setBody("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPosting(false);
    }
  }

  return (
    <div className="min-h-screen">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-ink/90 px-4 py-3 backdrop-blur sm:px-5">
        <Link href="/" aria-label="Klarity home">
          <Logo />
        </Link>
        <Tag tone="outline">Shared project · {permissionLabel}</Tag>
      </div>

      <div className="mx-auto max-w-5xl space-y-6 px-4 pb-16 pt-6 sm:px-6 sm:pb-24 sm:pt-8">
        <header>
          <p className="label">Shared research project</p>
          <h1 className="mt-2 break-words text-3xl font-normal tracking-[-0.035em] sm:text-4xl md:text-5xl">
            {project.project.title}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-muted">{project.project.question}</p>
          <MetaRow
            className="mt-6"
            items={[
              { label: "Papers", value: papers.length },
              { label: "Figures", value: figures.length },
              { label: "Comments", value: comments.length },
              { label: "Updated", value: fmtDate(project.project.updatedAt) },
            ]}
          />
        </header>

        {retracted.length > 0 && (
          <p className="border border-ember/40 bg-ember/10 px-4 py-2 text-xs leading-5 text-ember" role="alert">
            Integrity notice: {retracted.length} reference{retracted.length === 1 ? " is" : "s are"}{" "}
            flagged as retracted or parody in this project&apos;s library.
          </p>
        )}

        {review && (
          <Panel title="Literature review" subtitle={`Style: ${review.variant}`}>
            <article className="max-w-3xl">
              <Markdown markdown={review.markdown} />
            </article>
          </Panel>
        )}

        {manuscript && (
          <Panel
            title="Manuscript draft"
            subtitle={
              manuscript.editedAt
                ? `Shared for feedback · edited ${fmtDateTime(manuscript.editedAt)} — not a final submission`
                : "Shared for feedback — not a final submission"
            }
            action={
              canEdit ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setDraft(manuscript.markdown);
                    setSaveError(null);
                    setEditing((v) => !v);
                  }}
                >
                  {editing ? "Close editor" : "Edit draft"}
                </Button>
              ) : undefined
            }
          >
            {editing && canEdit ? (
              <form onSubmit={saveManuscript} className="space-y-3">
                <textarea
                  aria-label="Manuscript markdown"
                  rows={22}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="w-full border border-line bg-panel-2 p-3 font-mono text-xs leading-6 text-fg focus:border-pink focus:outline-none"
                />
                {saveError && (
                  <p className="text-xs text-ember" role="alert">
                    {saveError}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" type="submit" loading={saving} disabled={!draft.trim()}>
                    Save draft
                  </Button>
                  <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                  <span className="text-[11px] text-muted">Markdown is supported.</span>
                </div>
              </form>
            ) : (
              <article className="max-w-3xl">
                <Markdown markdown={manuscript.markdown} />
              </article>
            )}
          </Panel>
        )}

        {figures.length > 0 && (
          <Panel title="Figures & tables" subtitle={`${figures.length} item(s)`}>
            <div className="space-y-6">
              {figures.map((figure, i) => (
                <figure key={figure.id} className="space-y-2">
                  <div className="rounded-[2px] border border-line bg-panel-2/40 p-4">
                    <FigureView
                      figure={figure}
                      projectId={token}
                      dataset={dataset}
                      imageBase={`/api/share/${token}`}
                    />
                  </div>
                  <figcaption className="text-xs leading-5 text-muted">
                    <span className="font-medium text-fg">Figure {i + 1}.</span> {figure.title}
                    {figure.caption ? ` — ${figure.caption}` : ""}
                  </figcaption>
                </figure>
              ))}
            </div>
          </Panel>
        )}

        {graph && graph.themes.length > 0 && (
          <Panel title="Evidence themes" subtitle={`${graph.themes.length} theme(s) synthesised from the library`}>
            <ul className="divide-y divide-line">
              {graph.themes.map((theme) => (
                <li key={theme.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-fg">{theme.label}</span>
                    <Tag tone={theme.consensus >= 0.2 ? "mint" : theme.consensus <= -0.2 ? "ember" : "neutral"}>
                      consensus {theme.consensus.toFixed(2)}
                    </Tag>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-muted">{theme.statement}</p>
                  <p className="mt-1 font-mono text-[11px] text-muted">
                    {theme.links.length} paper link(s)
                  </p>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        {gaps.length > 0 && (
          <Panel title="Research gaps" subtitle="Open questions identified from the evidence">
            <ul className="divide-y divide-line">
              {gaps.map((gap) => (
                <li key={gap.id} className="py-3">
                  <p className="text-sm text-fg">{gap.title}</p>
                  <p className="mt-1 text-xs leading-5 text-muted">{gap.question}</p>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        <Panel title="References" subtitle={`${papers.length} paper(s)`}>
          <ol className="ml-5 list-decimal space-y-2 text-xs leading-5 text-muted">
            {papers.map((p) => {
              const flag = integrityByPaper.get(p.id);
              return (
                <li key={p.id}>
                  <span className="text-fg">{p.title}</span>
                  {p.authors.length > 0 && <> — {p.authors.slice(0, 3).join(", ")}{p.authors.length > 3 ? " et al." : ""}</>}
                  {p.venue && <> · {p.venue}</>}
                  {p.year && <> · {p.year}</>}
                  {p.url && (
                    <>
                      {" · "}
                      <a href={p.url} target="_blank" rel="noreferrer" className="text-pink underline">
                        link
                      </a>
                    </>
                  )}
                  {flag?.retracted && (
                    <>
                      {" "}
                      <Tag tone="ember">Retracted</Tag>
                    </>
                  )}
                  {flag?.parody && (
                    <>
                      {" "}
                      <Tag tone="ember">Parody</Tag>
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        </Panel>

        <Panel
          title="Comments"
          subtitle={
            canComment
              ? "Feedback from collaborators and reviewers"
              : "This link is read-only — comments are disabled"
          }
          action={<Tag tone="outline">{comments.length}</Tag>}
        >
          {comments.length === 0 ? (
            <p className="text-xs text-muted">No comments yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {comments.map((c) => (
                <li key={c.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-medium text-fg">{c.authorName}</span>
                    <span className="font-mono text-[11px] text-muted">
                      {fmtDateTime(c.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-fg">{c.body}</p>
                </li>
              ))}
            </ul>
          )}

          {canComment && (
            <form onSubmit={addComment} className="mt-5 space-y-3 border-t border-line pt-4">
              <input
                aria-label="Your name"
                name="authorName"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                className="w-full max-w-sm border border-line bg-panel-2 px-3 py-2 text-sm text-fg focus:border-pink focus:outline-none"
              />
              <textarea
                aria-label="Comment"
                name="body"
                rows={3}
                placeholder="Share feedback or a question…"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={4000}
                className="w-full border border-line bg-panel-2 p-3 text-sm leading-6 text-fg focus:border-pink focus:outline-none"
              />
              {error && (
                <p className="text-xs text-ember" role="alert">
                  {error}
                </p>
              )}
              <Button size="sm" type="submit" loading={posting}>
                Post comment
              </Button>
            </form>
          )}
        </Panel>

        <p className="text-center text-[11px] text-muted">
          Shared with Klarity · {permissionLabel.toLowerCase()} access · does not include private
          notes or workspace data.
        </p>
      </div>
    </div>
  );
}
