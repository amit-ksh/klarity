"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Paper, SharedComment, SharedProject } from "@/lib/schemas";
import { Button, Logo, Markdown, MetaRow, Panel, Tag, SkipLink } from "@/components/ui";
import { useEmbeddedFigures } from "@/components/workspace/EmbeddedFigure";
import { FigureView } from "@/components/workspace/FigureView";
import { figureHeading } from "@/lib/embeds";
import { SourceSheet, type SourceTarget } from "@/components/workspace/SourceSheet";
import { everyStyle, resolveReferences, styleDraft } from "@/lib/citation-style";
import { quoteIsGone } from "@/lib/diff";
import { CommentSidebar, NAME_KEY, type CommentSidebarHandle, type Composer } from "./CommentSidebar";
import { InlineDraftEditor } from "./InlineDraftEditor";
import { caretAt, findQuoteRange, highlightApi } from "./textRanges";

/** Deterministic formatting so server and browser render identical text (no hydration mismatch). */
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });

const version = (m: { createdAt: string; editedAt?: string }) => m.editedAt ?? m.createdAt;
const STATUS_LABEL: Record<string, string> = {
  queued: "queued",
  discovering: "finding papers",
  analyzing: "analysing papers",
  "awaiting-approval": "waiting for the author to approve the library",
  synthesizing: "synthesising evidence",
  writing: "writing the review",
};

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; at: string }
  | { kind: "error"; message: string }
  | { kind: "conflict"; mine: string; theirs: NonNullable<SharedProject["manuscript"]> };

type SelectionPrompt = { top: number; left: number; target: "review" | "manuscript"; quote: string };

export function SharedProjectView({ token, project }: { token: string; project: SharedProject }) {
  const { review, figures, graph, gaps, papers, dataset, integrity } = project;
  const permission = project.share.permission;
  const canComment = permission !== "read" && project.share.allowComments;
  const canEdit = permission === "edit";
  const permissionLabel = permission === "edit" ? "Can edit draft" : permission === "comment" ? "Can comment" : "Read only";

  const [comments, setComments] = useState<SharedComment[]>(project.comments);
  const [manuscript, setManuscript] = useState(project.manuscript);
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  // Edits are recorded under this name, so there is no editing without one.
  const [editorName, setEditorName] = useState("");
  const [nameDraft, setNameDraft] = useState("");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(NAME_KEY)?.trim() ?? "";
      setEditorName(saved);
      setNameDraft(saved);
    } catch {
      /* storage unavailable */
    }
  }, []);
  function startEditing(e: React.FormEvent) {
    e.preventDefault();
    const name = nameDraft.trim();
    if (!name) return;
    setEditorName(name);
    try {
      localStorage.setItem(NAME_KEY, name);
    } catch {
      /* storage unavailable */
    }
  }
  const [composer, setComposer] = useState<Composer>({ target: "general", targetId: null, quote: null });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [prompt, setPrompt] = useState<SelectionPrompt | null>(null);
  const [source, setSource] = useState<SourceTarget | null>(null);
  const sidebar = useRef<CommentSidebarHandle>(null);
  const drawer = useRef<CommentSidebarHandle>(null);
  const ranges = useRef(new Map<string, Range>());

  const embed = { figures, projectId: token, dataset, imageBase: `/api/share/${token}` };
  const inReview = useEmbeddedFigures({ ...embed, numberFrom: review?.markdown });
  const inDraft = useEmbeddedFigures({ ...embed, numberFrom: manuscript?.markdown });
  const labels = manuscript ? inDraft.labels : inReview.labels;

  const integrityByPaper = useMemo(() => new Map(integrity.map((r) => [r.paperId, r])), [integrity]);
  const retracted = integrity.filter((r) => r.retracted || r.parody);
  const byId = useMemo(() => new Map(papers.map((p) => [p.id, p])), [papers]);
  const style = project.project.citationStyle;
  const reviewRefs = useMemo(
    () => resolveReferences(review?.markdown ?? "", review?.references, papers),
    [review, papers],
  );
  const draftRefs = useMemo(
    () => resolveReferences(manuscript?.markdown ?? "", manuscript?.references ?? review?.references, papers),
    [manuscript, review, papers],
  );
  const refs = manuscript ? draftRefs : reviewRefs;
  const shownReview = useMemo(
    () => (review ? styleDraft(review.markdown, reviewRefs, papers, style) : null),
    [review, reviewRefs, papers, style],
  );
  const shownDraft = useMemo(
    () => (manuscript ? styleDraft(manuscript.markdown, draftRefs, papers, style) : null),
    [manuscript, draftRefs, papers, style],
  );
  const citedIds = new Set(refs.map((r) => r.paperId));
  const uncited = papers.filter((p) => !citedIds.has(p.id));

  const openCitation = useCallback(
    (n: number, engine?: string, list = refs) => {
      const ref = list.find((r) => r.n === n);
      const paper = ref ? byId.get(ref.paperId) : papers[n - 1];
      if (paper) setSource({ paper, citationNumber: n, engine });
    },
    [refs, byId, papers],
  );
  const openPaper = (paper: Paper, extra: Partial<SourceTarget> = {}) => {
    const ref = refs.find((r) => r.paperId === paper.id);
    setSource({ paper, citationNumber: ref?.n, ...extra });
  };

  /* ── comments: live refresh ── */
  useEffect(() => {
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      const res = await fetch(`/api/share/${token}/comments`, { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      const data = (await res.json().catch(() => null)) as { comments?: SharedComment[] } | null;
      if (data?.comments) setComments(data.comments);
    };
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, [token]);

  /* ── draft: pick up a co-author's newer save while idle ── */
  useEffect(() => {
    if (!canEdit) return;
    const id = window.setInterval(async () => {
      if (document.visibilityState !== "visible" || document.activeElement?.tagName === "TEXTAREA") return;
      const res = await fetch(`/api/share/${token}`, { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      const data = (await res.json().catch(() => null)) as { project?: SharedProject } | null;
      const theirs = data?.project?.manuscript;
      setManuscript((cur) => (theirs && cur && version(theirs) > version(cur) ? theirs : cur));
    }, 45_000);
    return () => window.clearInterval(id);
  }, [canEdit, token]);

  async function persist(markdown: string, force = false) {
    if (!manuscript) return;
    setSave({ kind: "saving" });
    setManuscript({ ...manuscript, markdown });
    try {
      const res = await fetch(`/api/share/${token}/manuscript`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          markdown,
          authorName: editorName,
          ...(force ? {} : { baseVersion: version(manuscript) }),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        manuscript?: NonNullable<SharedProject["manuscript"]>;
        error?: string;
      };
      if (res.status === 409 && data.manuscript) {
        setSave({ kind: "conflict", mine: markdown, theirs: data.manuscript });
        return;
      }
      if (!res.ok || !data.manuscript) throw new Error(data.error ?? "Could not save the draft");
      setManuscript(data.manuscript);
      setSave({ kind: "saved", at: data.manuscript.editedAt ?? new Date().toISOString() });
    } catch (err) {
      setSave({ kind: "error", message: (err as Error).message });
    }
  }

  /* ── select text → "Comment" prompt ── */
  useEffect(() => {
    if (!canComment) return;
    let timer = 0;
    const onChange = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const sel = window.getSelection();
        const text = sel?.toString().trim() ?? "";
        if (!sel || sel.isCollapsed || text.length < 2 || document.activeElement?.tagName === "TEXTAREA") {
          setPrompt(null);
          return;
        }
        const range = sel.getRangeAt(0);
        const startHost = (range.startContainer.parentElement ?? null)?.closest<HTMLElement>("[data-comment-target]");
        const endHost = (range.endContainer.parentElement ?? null)?.closest<HTMLElement>("[data-comment-target]");
        if (!startHost || startHost !== endHost) {
          setPrompt(null);
          return;
        }
        const rect = range.getBoundingClientRect();
        setPrompt({
          top: rect.top + window.scrollY - 40,
          left: Math.min(Math.max(rect.left + rect.width / 2 + window.scrollX, 60), window.innerWidth - 60),
          target: startHost.dataset.commentTarget as "review" | "manuscript",
          quote: text.replace(/\s+/g, " ").slice(0, 600),
        });
      }, 120);
    };
    document.addEventListener("selectionchange", onChange);
    return () => {
      document.removeEventListener("selectionchange", onChange);
      window.clearTimeout(timer);
    };
  }, [canComment]);

  const focusComposer = () => {
    const wide = window.matchMedia("(min-width: 1024px)").matches;
    if (!wide) setDrawerOpen(true);
    window.setTimeout(() => (wide ? sidebar : drawer).current?.focusComposer(), 60);
  };

  function startComment(next: Composer) {
    setComposer(next);
    setPrompt(null);
    window.getSelection()?.removeAllRanges();
    focusComposer();
  }

  /* ── highlight quoted passages in the text ── */
  const paintHighlights = useCallback(() => {
    const api = highlightApi();
    ranges.current.clear();
    for (const c of comments) {
      if (!c.quote || c.resolvedAt || (c.target !== "review" && c.target !== "manuscript")) continue;
      const host = document.querySelector<HTMLElement>(`[data-comment-target="${c.target}"]`);
      const range = host ? findQuoteRange(host, c.quote) : null;
      if (range) ranges.current.set(c.id, range);
    }
    if (!api) return;
    const all = [...ranges.current.entries()];
    api.registry.set("klarity-comment", new api.Highlight(...all.filter(([id]) => id !== activeId).map(([, r]) => r)));
    const active = activeId ? ranges.current.get(activeId) : undefined;
    api.registry.set("klarity-comment-active", new api.Highlight(...(active ? [active] : [])));
  }, [comments, activeId]);

  useEffect(() => {
    const id = window.requestAnimationFrame(paintHighlights);
    return () => window.cancelAnimationFrame(id);
  }, [paintHighlights, manuscript, save.kind]);

  // Late renders (math, diagrams, a co-author's draft) replace text nodes: repaint after them.
  useEffect(() => {
    const main = document.getElementById("share-main");
    if (!main) return;
    let frame = 0;
    const observer = new MutationObserver(() => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(paintHighlights);
    });
    observer.observe(main, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [paintHighlights]);

  useEffect(
    () => () => {
      const api = highlightApi();
      api?.registry.delete("klarity-comment");
      api?.registry.delete("klarity-comment-active");
    },
    [],
  );

  function activate(c: SharedComment) {
    setActiveId(c.id);
    const range = ranges.current.get(c.id);
    const el =
      range?.startContainer.parentElement ??
      (c.target === "figure" ? document.getElementById(`figure-${c.targetId}`) : null) ??
      (c.target === "review" ? document.getElementById("review") : null) ??
      (c.target === "manuscript" ? document.getElementById("draft") : null);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    if (!window.matchMedia("(min-width: 1024px)").matches) setDrawerOpen(false);
  }

  /** Clicking highlighted text focuses its comment. */
  function onTextClick(e: React.MouseEvent) {
    if (!ranges.current.size || window.getSelection()?.toString().trim()) return;
    const pos = caretAt(e.clientX, e.clientY);
    if (!pos) return;
    for (const [id, range] of ranges.current) {
      try {
        if (range.isPointInRange(pos.node, pos.offset)) {
          setActiveId(id);
          if (!window.matchMedia("(min-width: 1024px)").matches) setDrawerOpen(true);
          return;
        }
      } catch {
        /* node outside range's document */
      }
    }
  }

  const figureComments = (id: string) => comments.filter((c) => c.target === "figure" && c.targetId === id).length;
  const ready = Boolean(review || manuscript || figures.length);
  const sections = [
    review && { id: "review", label: "Review" },
    manuscript && { id: "draft", label: "Draft" },
    figures.length > 0 && { id: "figures", label: "Figures" },
    graph && graph.themes.length > 0 && { id: "evidence", label: "Evidence" },
    gaps.length > 0 && { id: "gaps", label: "Gaps" },
    papers.length > 0 && { id: "references", label: "References" },
  ].filter(Boolean) as { id: string; label: string }[];

  const sidebarProps = {
    token,
    comments,
    figures,
    figureLabels: labels,
    canComment,
    hasReview: Boolean(review),
    hasManuscript: Boolean(manuscript),
    composer,
    onComposerChange: setComposer,
    onPosted: (c: SharedComment) => {
      setComments((prev) => [...prev, c]);
      setActiveId(c.id);
    },
    activeId,
    onActivate: activate,
    textChanged: (c: SharedComment) => {
      const draft = c.target === "review" ? review : c.target === "manuscript" ? manuscript : null;
      if (!c.quote || !draft || !quoteIsGone(draft.markdown, c.quote)) return false;
      return quoteIsGone(draft.markdown, c.quote, everyStyle(draft.markdown, draft.references ?? review?.references, papers));
    },
  };

  return (
    <div className="min-h-screen">
      <SkipLink to="share-main" />
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-line bg-ink/90 px-4 backdrop-blur sm:px-5">
        <Link href="/" aria-label="Klarity home" className="shrink-0">
          <Logo />
        </Link>
        <nav aria-label="Sections" className="hidden min-w-0 items-center gap-1 overflow-x-auto md:flex">
          {sections.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="px-2 py-1 text-xs text-muted transition-colors hover:text-fg">
              {s.label}
            </a>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          <Tag tone="outline">
            <span className="hidden sm:inline">Shared project · </span>
            {permissionLabel}
          </Tag>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 border border-line px-2.5 text-xs text-fg lg:hidden"
            aria-label={`Open comments (${comments.length})`}
          >
            Comments <span className="font-mono text-muted">{comments.length}</span>
          </button>
        </div>
      </div>

      <div className="mx-auto flex max-w-7xl gap-6 px-4 sm:px-6">
        <main id="share-main" tabIndex={-1} className="focus:outline-none min-w-0 flex-1 space-y-6 pb-16 pt-6 sm:pb-24 sm:pt-8" onClick={onTextClick}>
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
                { label: "Updated", value: fmtDate(manuscript?.editedAt ?? project.project.updatedAt) },
              ]}
            />
          </header>

          {retracted.length > 0 && (
            <p className="border border-ember/40 bg-ember/10 px-4 py-2 text-xs leading-5 text-ember" role="alert">
              Integrity notice: {retracted.length} reference{retracted.length === 1 ? " is" : "s are"} flagged as
              retracted or parody in this project&apos;s library.
            </p>
          )}

          {!ready && (
            <Panel title="Still being prepared">
              <p className="text-sm leading-6 text-muted">
                {project.project.status === "failed"
                  ? "The author's research run stopped before a review was written. Check back after they retry."
                  : `The author's research run is ${STATUS_LABEL[project.project.status] ?? "in progress"}. The review, draft and figures appear here once they're ready — refresh this page later.`}
              </p>
            </Panel>
          )}

          {review && (
            <section id="review" className="scroll-mt-20">
              <Panel
                title="Literature review"
                subtitle={`Style: ${review.variant} · click a [n] citation to see its source`}
                action={
                  canComment ? (
                    <Button size="sm" variant="ghost" onClick={() => startComment({ target: "review", targetId: null, quote: null })}>
                      Comment
                    </Button>
                  ) : undefined
                }
              >
                <article className="max-w-3xl" data-comment-target="review">
                  <Markdown
                    markdown={shownReview?.markdown ?? ""}
                    onCitation={(n) => openCitation(n, review.engine, reviewRefs)}
                    renderFigure={inReview.renderFigure}
                  />
                </article>
              </Panel>
            </section>
          )}

          {manuscript && (
            <section id="draft" className="scroll-mt-20">
              <Panel
                title="Manuscript draft"
                subtitle={
                  canEdit
                    ? "You can edit this draft — click any paragraph to change it. Changes save automatically."
                    : manuscript.editedAt
                      ? `Shared for feedback · edited ${fmtDateTime(manuscript.editedAt)} — not a final submission`
                      : "Shared for feedback — not a final submission"
                }
                action={
                  canEdit ? (
                    <span className="text-[11px] text-muted" role="status" aria-live="polite">
                      {save.kind === "saving"
                        ? "Saving…"
                        : save.kind === "saved"
                          ? `Saved · ${fmtDateTime(save.at)}`
                          : manuscript.editedAt
                            ? `Last edited ${fmtDateTime(manuscript.editedAt)}`
                            : "Not edited yet"}
                    </span>
                  ) : canComment ? (
                    <Button size="sm" variant="ghost" onClick={() => startComment({ target: "manuscript", targetId: null, quote: null })}>
                      Comment
                    </Button>
                  ) : undefined
                }
              >
                {save.kind === "error" && (
                  <p className="mb-3 border border-ember/40 bg-ember/10 px-3 py-2 text-xs text-ember" role="alert">
                    {save.message}
                  </p>
                )}
                {save.kind === "conflict" && (
                  <div className="mb-3 flex flex-wrap items-center gap-2 border border-acid/40 bg-acid/10 px-3 py-2 text-xs text-fg" role="alert">
                    <span className="flex-1">Someone else saved a newer version while you were editing.</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setManuscript(save.theirs);
                        setSave({ kind: "idle" });
                      }}
                    >
                      Load their version
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => persist(save.mine, true)}>
                      Keep mine
                    </Button>
                  </div>
                )}
                {canEdit &&
                  (editorName ? (
                    <p className="mb-3 text-[11px] text-muted">
                      Editing as <span className="text-fg">{editorName}</span>.{" "}
                      <button type="button" onClick={() => setEditorName("")} className="underline hover:text-fg">
                        Change name
                      </button>
                    </p>
                  ) : (
                    <form onSubmit={startEditing} className="mb-4 flex flex-wrap items-center gap-2">
                      <input
                        aria-label="Your name for edits"
                        value={nameDraft}
                        onChange={(e) => setNameDraft(e.target.value)}
                        maxLength={80}
                        placeholder="Your name"
                        className="h-8 border border-line bg-panel-2 px-2.5 text-xs text-fg focus:border-pink focus:outline-none"
                      />
                      <Button size="sm" type="submit" disabled={!nameDraft.trim()}>
                        Start editing
                      </Button>
                      <span className="text-[11px] text-muted">The author sees this name next to your changes.</span>
                    </form>
                  ))}
                <article className="max-w-3xl" data-comment-target="manuscript">
                  {canEdit ? (
                    <InlineDraftEditor
                      markdown={manuscript.markdown}
                      onCommit={(md) => persist(md)}
                      onCitation={(n) => openCitation(n, manuscript.engine)}
                      renderFigure={inDraft.renderFigure}
                      styleBlock={shownDraft?.block}
                      disabled={save.kind === "conflict" || !editorName}
                    />
                  ) : (
                    <Markdown
                      markdown={shownDraft?.markdown ?? ""}
                      onCitation={(n) => openCitation(n, manuscript.engine)}
                      renderFigure={inDraft.renderFigure}
                    />
                  )}
                </article>
              </Panel>
            </section>
          )}

          {canEdit && !manuscript && ready && (
            <p className="border border-line bg-panel px-4 py-3 text-xs leading-5 text-muted">
              This link allows editing the manuscript draft, but the author hasn&apos;t generated one yet.
            </p>
          )}

          {figures.length > 0 && (
            <section id="figures" className="scroll-mt-20">
              <Panel title="Figures & tables" subtitle={`${figures.length} item(s)`}>
                <div className="space-y-6">
                  {figures.map((figure) => {
                    const n = figureComments(figure.id);
                    return (
                      <figure key={figure.id} id={`figure-${figure.id}`} className="scroll-mt-20 space-y-2">
                        <div className="rounded-[2px] border border-line bg-panel-2/40 p-4">
                          <FigureView figure={figure} projectId={token} dataset={dataset} imageBase={`/api/share/${token}`} />
                        </div>
                        <figcaption className="flex flex-wrap items-start justify-between gap-2 text-xs leading-5 text-muted">
                          <span className="min-w-0 flex-1">
                            <span className="font-medium text-fg">{figureHeading(labels.get(figure.id), figure.title)}</span>
                            {figure.caption ? ` — ${figure.caption}` : ""}
                          </span>
                          {(canComment || n > 0) && (
                            <button
                              type="button"
                              onClick={() =>
                                canComment
                                  ? startComment({ target: "figure", targetId: figure.id, quote: null })
                                  : focusComposer()
                              }
                              className="shrink-0 text-[11px] text-pink underline-offset-2 hover:underline"
                            >
                              {canComment ? "Comment" : "Comments"}
                              {n > 0 ? ` (${n})` : ""}
                            </button>
                          )}
                        </figcaption>
                      </figure>
                    );
                  })}
                </div>
              </Panel>
            </section>
          )}

          {graph && graph.themes.length > 0 && (
            <section id="evidence" className="scroll-mt-20">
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
                      <details className="mt-1.5">
                        <summary className="cursor-pointer font-mono text-[11px] text-muted hover:text-fg">
                          {theme.links.length} supporting paper{theme.links.length === 1 ? "" : "s"}
                        </summary>
                        <ul className="mt-2 space-y-1.5">
                          {theme.links.map((link) => {
                            const paper = byId.get(link.paperId);
                            if (!paper) return null;
                            return (
                              <li key={link.paperId} className="flex items-start gap-2 text-xs leading-5">
                                <Tag tone={link.stance === "supports" ? "mint" : link.stance === "contradicts" ? "ember" : "neutral"}>
                                  {link.stance}
                                </Tag>
                                <button
                                  type="button"
                                  onClick={() => openPaper(paper, { claim: theme.statement, evidence: link.evidence })}
                                  className="text-left text-fg underline-offset-2 hover:text-pink hover:underline"
                                >
                                  {paper.title}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </details>
                    </li>
                  ))}
                </ul>
              </Panel>
            </section>
          )}

          {gaps.length > 0 && (
            <section id="gaps" className="scroll-mt-20">
              <Panel title="Research gaps" subtitle="Open questions identified from the evidence">
                <ul className="divide-y divide-line">
                  {gaps.map((gap) => (
                    <li key={gap.id} className="py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm text-fg">{gap.title}</p>
                        <Tag tone="outline">{gap.kind}</Tag>
                      </div>
                      <p className="mt-1 text-xs leading-5 text-muted">{gap.question}</p>
                      {gap.rationale && <p className="mt-1 text-xs leading-5 text-muted">{gap.rationale}</p>}
                    </li>
                  ))}
                </ul>
              </Panel>
            </section>
          )}

          {papers.length > 0 && (
            <section id="references" className="scroll-mt-20">
              <Panel title="References" subtitle={`${papers.length} paper(s) · click a title to see its details`}>
                <ol className="ml-6 list-decimal space-y-2 text-xs leading-5 text-muted">
                  {refs.map((r) => {
                    const p = byId.get(r.paperId);
                    return p ? <ReferenceItem key={r.paperId} paper={p} n={r.n} flag={integrityByPaper.get(p.id)} onOpen={() => openPaper(p)} /> : null;
                  })}
                </ol>
                {uncited.length > 0 && (
                  <>
                    <p className="label mb-2 mt-5">Also in the library (not cited)</p>
                    <ul className="ml-6 list-disc space-y-2 text-xs leading-5 text-muted">
                      {uncited.map((p) => (
                        <ReferenceItem key={p.id} paper={p} flag={integrityByPaper.get(p.id)} onOpen={() => openPaper(p)} />
                      ))}
                    </ul>
                  </>
                )}
              </Panel>
            </section>
          )}

          <p className="text-center text-[11px] text-muted">
            Shared with Klarity · {permissionLabel.toLowerCase()} access · does not include private notes or workspace data.
          </p>
        </main>

        <aside className="hidden w-[340px] shrink-0 lg:block">
          <div className="sticky top-14 h-[calc(100vh-3.5rem)] py-6">
            <CommentSidebar ref={sidebar} {...sidebarProps} />
          </div>
        </aside>
      </div>

      {drawerOpen && (
        <div className="lg:hidden">
          <div className="fixed inset-0 z-40 bg-ink/70 backdrop-blur-sm" aria-hidden onClick={() => setDrawerOpen(false)} />
          <div role="dialog" aria-modal="true" aria-label="Comments" className="fixed inset-y-0 right-0 z-50 w-full max-w-sm">
            <CommentSidebar ref={drawer} {...sidebarProps} onClose={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}

      {prompt && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => startComment({ target: prompt.target, targetId: null, quote: prompt.quote })}
          style={{ top: prompt.top, left: prompt.left }}
          className="absolute z-30 -translate-x-1/2 border border-pink bg-pink px-3 py-1.5 text-xs font-medium text-ink shadow-lg hover:bg-pink/90"
        >
          💬 Comment
        </button>
      )}

      {source && <SourceSheet target={source} onClose={() => setSource(null)} />}
    </div>
  );
}

function ReferenceItem({
  paper,
  n,
  flag,
  onOpen,
}: {
  paper: Paper;
  n?: number;
  flag?: { retracted: boolean; parody: boolean };
  onOpen: () => void;
}) {
  return (
    <li value={n}>
      <button type="button" onClick={onOpen} className="text-left text-fg underline-offset-2 hover:text-pink hover:underline">
        {paper.title}
      </button>
      {paper.authors.length > 0 && (
        <>
          {" "}
          — {paper.authors.slice(0, 3).join(", ")}
          {paper.authors.length > 3 ? " et al." : ""}
        </>
      )}
      {paper.venue && <> · {paper.venue}</>}
      {paper.year && <> · {paper.year}</>}
      {paper.url && (
        <>
          {" · "}
          <a href={paper.url} target="_blank" rel="noreferrer" className="text-pink underline">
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
}
