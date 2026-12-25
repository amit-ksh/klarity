"use client";

import { useState } from "react";
import { everyStyle } from "@/lib/citation-style";
import { quoteIsGone } from "@/lib/diff";
import type { Comment, ProjectBundle } from "@/lib/schemas";
import { Button, Tag } from "@/components/ui";
import { MentionText, MentionTextarea, mentionedIn } from "./MentionTextarea";
import { useCan } from "./role";

const boxClass =
  "w-full border border-line bg-panel-2 p-2.5 text-sm leading-6 text-fg focus:border-pink focus:outline-none";

type Call = (key: string, url: string, init: RequestInit) => Promise<boolean>;

export function CommentThreads({
  bundle,
  targetLabel,
  call,
  busy,
}: {
  bundle: ProjectBundle;
  targetLabel: (c: Comment) => string;
  call: Call;
  busy: string | null;
}) {
  const { comments, project, review, manuscript, papers, viewer, members } = bundle;
  const canEdit = useCan("editor");
  const canComment = useCan("commenter");
  const [showResolved, setShowResolved] = useState(false);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");

  const base = `/api/projects/${project.id}/comments`;
  const send = (key: string, url: string, method: string, body?: unknown) =>
    call(key, url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const threads = comments.filter((c) => !c.parentId);
  const resolvedCount = threads.filter((c) => c.resolvedAt).length;
  const shown = threads.filter((c) => showResolved || !c.resolvedAt);

  const quoteChanged = (c: Comment) => {
    const draft = c.target === "review" ? review : c.target === "manuscript" ? manuscript : null;
    if (!c.quote || !draft || !quoteIsGone(draft.markdown, c.quote)) return false;
    return quoteIsGone(draft.markdown, c.quote, everyStyle(draft.markdown, draft.references ?? review?.references, papers));
  };

  const item = (c: Comment) => {
    const own = c.authorId !== null && c.authorId === viewer?.userId;
    const linkClass = "hover:text-fg disabled:opacity-50";
    return (
      <div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-fg">{c.authorName}</span>
          {!c.authorId && <Tag tone="lilac">via share link</Tag>}
          {!c.parentId && <Tag tone="outline">{targetLabel(c)}</Tag>}
          <span className="font-mono text-[11px] text-muted">
            {new Date(c.createdAt).toLocaleString()}
            {c.editedAt ? " · edited" : ""}
          </span>
          {c.resolvedAt && <Tag tone="mint">Resolved by {c.resolvedBy}</Tag>}
        </div>
        {c.quote && (
          <blockquote className="mt-2 border-l-2 border-pink/60 pl-2 text-xs italic leading-5 text-muted">
            “{c.quote}”
            {quoteChanged(c) && <span className="ml-2 not-italic text-acid">This text has since changed</span>}
          </blockquote>
        )}
        {editing === c.id ? (
          <form
            className="mt-2 space-y-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await send(`edit-${c.id}`, `${base}/${c.id}`, "PATCH", { body: text, mentions: mentionedIn(text, members) })) setEditing(null);
            }}
          >
            <MentionTextarea aria-label="Edit comment" rows={3} value={text} onValue={setText} members={members} className={boxClass} />
            <div className="flex gap-2">
              <Button size="sm" type="submit" loading={busy === `edit-${c.id}`} disabled={!text.trim()}>
                Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-fg">
            <MentionText body={c.body} mentions={c.mentions} members={members} />
          </p>
        )}
        <div className="mt-1.5 flex gap-3 text-[11px] text-muted">
          {canComment && !c.parentId && !c.resolvedAt && (
            <button
              type="button"
              className={linkClass}
              onClick={() => {
                setReplyTo(replyTo === c.id ? null : c.id);
                setReply("");
              }}
            >
              Reply
            </button>
          )}
          {!c.parentId && (own || canEdit) && (
            <button
              type="button"
              className={linkClass}
              disabled={busy === `resolve-${c.id}`}
              onClick={() => send(`resolve-${c.id}`, `${base}/${c.id}`, "PATCH", { resolved: !c.resolvedAt })}
            >
              {c.resolvedAt ? "Reopen" : "Resolve"}
            </button>
          )}
          {own && (
            <button
              type="button"
              className={linkClass}
              onClick={() => {
                setEditing(c.id);
                setText(c.body);
              }}
            >
              Edit
            </button>
          )}
          {(own || canEdit) && (
            <button
              type="button"
              className="hover:text-ember disabled:opacity-50"
              disabled={busy === `del-${c.id}`}
              onClick={() => {
                const replies = comments.filter((r) => r.parentId === c.id).length;
                if (replies && !window.confirm(`Delete this comment and its ${replies === 1 ? "reply" : `${replies} replies`}?`))
                  return;
                void send(`del-${c.id}`, `${base}/${c.id}`, "DELETE");
              }}
            >
              Delete
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="mt-5">
      {resolvedCount > 0 && (
        <label className="mb-2 flex items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={showResolved}
            onChange={(e) => setShowResolved(e.target.checked)}
            className="h-3.5 w-3.5 accent-pink"
          />
          Show resolved ({resolvedCount})
        </label>
      )}
      {shown.length === 0 ? (
        <p className="text-xs text-muted">{resolvedCount ? "No open comments." : "No comments yet."}</p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((c) => (
            <li key={c.id} className="py-3">
              {item(c)}
              <ul className="ml-4 space-y-3 border-l border-line pl-4 empty:hidden [&>li]:mt-3">
                {comments
                  .filter((r) => r.parentId === c.id)
                  .map((r) => (
                    <li key={r.id}>{item(r)}</li>
                  ))}
              </ul>
              {replyTo === c.id && (
                <form
                  className="ml-4 mt-3 space-y-2 border-l border-line pl-4"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (await send(`reply-${c.id}`, base, "POST", { body: reply, parentId: c.id, mentions: mentionedIn(reply, members) })) {
                      setReply("");
                      setReplyTo(null);
                    }
                  }}
                >
                  <MentionTextarea
                    aria-label="Reply"
                    rows={2}
                    value={reply}
                    onValue={setReply}
                    members={members}
                    placeholder={`Reply to ${c.authorName}…`}
                    className={boxClass}
                  />
                  <Button size="sm" type="submit" loading={busy === `reply-${c.id}`} disabled={!reply.trim()}>
                    Post reply
                  </Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
