"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { roleAtLeast, type ProjectBundle } from "@/lib/schemas";
import { track } from "@/lib/analytics";
import {
  Button,
  EmptyState,
  LogoLoader,
  MetaRow,
  StatusChip,
  Tag,
  buttonStyles,
} from "@/components/ui";
import { DataTab } from "./DataTab";
import { EvidenceTab } from "./EvidenceTab";
import { ExploreTab } from "./ExploreTab";
import { FiguresTab } from "./FiguresTab";
import { GapsTab } from "./GapsTab";
import { IntegrityTab } from "./IntegrityTab";
import { LibraryTab } from "./LibraryTab";
import { MemoryTab } from "./MemoryTab";
import { MonitorTab } from "./MonitorTab";
import { PaperTab } from "./PaperTab";
import { PipelineTab } from "./PipelineTab";
import { ReviewTab } from "./ReviewTab";
import { ScreeningTab } from "./ScreeningTab";
import { ShareTab } from "./ShareTab";
import { TeamTab } from "./TeamTab";
import { RoleProvider } from "./role";
import { isRunning, statusLabel, statusTone } from "./status";

type Tab =
  | "library"
  | "explore"
  | "screen"
  | "evidence"
  | "gaps"
  | "review"
  | "memory"
  | "monitor"
  | "data"
  | "figures"
  | "paper"
  | "integrity"
  | "team"
  | "share"
  | "logs";

const TAB_IDS: Tab[] = [
  "library",
  "explore",
  "screen",
  "evidence",
  "gaps",
  "review",
  "memory",
  "monitor",
  "data",
  "figures",
  "paper",
  "integrity",
  "team",
  "share",
  "logs",
];
const isTab = (value: string | null): value is Tab =>
  value != null && (TAB_IDS as string[]).includes(value);

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

export function WorkspaceClient({ id }: { id: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const queryTab = searchParams.get("tab") === "pipeline" ? "logs" : searchParams.get("tab");
  const [tab, setTab] = useState<Tab>(isTab(queryTab) ? queryTab : "library");
  const [actionError, setActionError] = useState<string | null>(null);
  const [awaitingPaper, setAwaitingPaper] = useState(false);
  const [awaitingIngest, setAwaitingIngest] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Keep the active tab in sync with URL changes (e.g. from the mascot assistant).
  useEffect(() => {
    const raw = searchParams.get("tab");
    const next = raw === "pipeline" ? "logs" : raw;
    if (isTab(next)) setTab(next);
  }, [searchParams]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const query = useQuery<ProjectBundle>({
    queryKey: ["project", id],
    queryFn: () => json<ProjectBundle>(`/api/projects/${id}`),
    retry: false,
    refetchInterval: (q) => {
      const bundle = q.state.data as ProjectBundle | undefined;
      if (!bundle) return 1_500;
      return isRunning(bundle.project.status) || awaitingPaper || awaitingIngest
        ? 2_500
        : bundle.members.length > 1
          ? 20_000 // pick up teammates' changes
          : false;
    },
  });

  // Stop polling once an Explore ingest has finished analysing every paper.
  useEffect(() => {
    if (!awaitingIngest || !query.data) return;
    const p = query.data.progress;
    if (p.total > 0 && p.analyzed >= p.total) setAwaitingIngest(false);
  }, [awaitingIngest, query.data]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["project", id] });

  const approve = useMutation({
    mutationFn: () => json(`/api/projects/${id}/approve`, { method: "POST" }),
    onSuccess: () => {
      track("library_approved", { projectId: id });
      return invalidate();
    },
    onError: (e: Error) => setActionError(e.message),
  });

  const note = useMutation({
    mutationFn: (input: { text: string; kind: string; paperId: string | null }) =>
      json(`/api/projects/${id}/notes`, { method: "POST", body: JSON.stringify(input) }),
    onSuccess: (_data, variables) => {
      track("note_added", { projectId: id, kind: variables.kind });
      return invalidate();
    },
    onError: (e: Error) => setActionError(e.message),
  });

  const rate = useMutation({
    mutationFn: (rating: "helpful" | "not-helpful") =>
      json(`/api/projects/${id}/review/rating`, {
        method: "POST",
        body: JSON.stringify({ rating }),
      }),
    onSuccess: (_data, rating) => {
      track("review_rated", { projectId: id, rating });
      return invalidate();
    },
    onError: (e: Error) => setActionError(e.message),
  });

  const check = useMutation({
    mutationFn: () => json(`/api/projects/${id}/monitor/check`, { method: "POST" }),
    onSuccess: () => {
      track("monitor_checked", { projectId: id });
      return invalidate();
    },
    onError: (e: Error) => setActionError(e.message),
  });

  const writePaper = useMutation({
    mutationFn: () => json(`/api/projects/${id}/paper`, { method: "POST" }),
    onSuccess: () => {
      track("manuscript_requested", { projectId: id });
      // The draft is written asynchronously by Inngest; poll until it lands.
      setAwaitingPaper(true);
      window.setTimeout(() => setAwaitingPaper(false), 45_000);
      return invalidate();
    },
    onError: (e: Error) => setActionError(e.message),
  });

  const remove = useMutation({
    mutationFn: () => json(`/api/projects/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      track("project_deleted", { projectId: id });
      await qc.invalidateQueries({ queryKey: ["projects"] });
      router.push("/projects");
    },
    onError: (e: Error) => setActionError(e.message),
  });

  if (query.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LogoLoader label="Opening workspace" />
      </div>
    );
  }

  if (query.error || !query.data) {
    return (
      <main id="main" className="mx-auto max-w-xl px-6 py-20">
        <EmptyState
          title="Project not found"
          description={(query.error as Error | null)?.message ?? "This project may have been deleted."}
          action={
            <Link href="/projects" className={buttonStyles({ variant: "primary" })}>
              Back to projects
            </Link>
          }
        />
      </main>
    );
  }

  const bundle = query.data;
  const role = bundle.viewer?.role ?? "viewer";
  const canEdit = roleAtLeast(role, "editor");
  const { project, papers, insights, progress, graph, gaps, review, notes, monitor, dataset, manuscript, figures, log } = bundle;
  const analyzed = progress.analyzed;
  const total = progress.total || papers.length;
  const themes = graph?.themes.length ?? 0;
  const consensus =
    graph && graph.themes.length
      ? graph.themes.reduce((sum, t) => sum + t.consensus, 0) / graph.themes.length
      : null;

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "library", label: "Library", count: papers.length },
    { id: "explore", label: "Explore" },
    { id: "screen", label: "Screen", count: bundle.screening.length },
    { id: "evidence", label: "Evidence", count: themes },
    { id: "gaps", label: "Gaps", count: gaps.length },
    { id: "review", label: "Review", count: review ? 1 : 0 },
    { id: "memory", label: "Memory", count: notes.length },
    { id: "monitor", label: "Monitor", count: monitor?.newPaperIds.length ?? 0 },
    { id: "data", label: "Data", count: dataset ? 1 : 0 },
    { id: "figures", label: "Figures", count: figures.length },
    { id: "paper", label: "Paper", count: manuscript ? 1 : 0 },
    { id: "integrity", label: "Integrity", count: bundle.integrity.length },
    { id: "team", label: "Team", count: bundle.members.length > 1 ? bundle.members.length : 0 },
    { id: "share", label: "Share", count: bundle.comments.length },
    { id: "logs", label: "Logs", count: log.length },
  ];
  const tabById = new Map(tabs.map((t) => [t.id, t]));
  const stages: { stage: string; tabs: Tab[] }[] = [
    { stage: "Discover", tabs: ["library", "explore", "screen"] },
    { stage: "Synthesise", tabs: ["evidence", "gaps", "review"] },
    { stage: "Write", tabs: ["data", "figures", "paper", "integrity"] },
    { stage: "Ongoing", tabs: ["memory", "monitor", "team", "share"] },
  ];

  function openTab(next: Tab) {
    track("workspace_tab_viewed", { projectId: id, tab: next });
    setTab(next);
    router.replace(`${pathname}?tab=${next}`, { scroll: false });
  }

  const renderTab = (t: { id: Tab; label: string; count?: number }, closeOnSelect = false) => (
    <button
      key={t.id}
      type="button"
      onClick={() => {
        openTab(t.id);
        if (closeOnSelect) setNavOpen(false);
      }}
      className={`flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 text-xs transition-colors ${
        tab === t.id ? "bg-panel-2 text-fg" : "text-muted hover:bg-panel hover:text-fg"
      }`}
    >
      {t.label}
      {t.count != null && t.count > 0 && (
        <span className="font-mono text-[10px] text-muted">{t.count}</span>
      )}
    </button>
  );

  return (
    <RoleProvider value={role}>
      <div className="flex min-h-screen flex-col">
        <div className="sticky top-0 z-10 border-b border-line bg-ink/90 backdrop-blur">
          <div className="flex items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-5">
            <button
              type="button"
              onClick={() => setNavOpen((v) => !v)}
              aria-label={navOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={navOpen}
              aria-controls="workspace-nav-panel"
              className="flex h-8 w-8 shrink-0 items-center justify-center border border-line bg-panel-2 text-fg transition-colors hover:border-pink xl:hidden"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                {navOpen ? (
                  <path d="M5 5l14 14M19 5L5 19" />
                ) : (
                  <>
                    <path d="M4 7h16" />
                    <path d="M4 12h16" />
                    <path d="M4 17h16" />
                  </>
                )}
              </svg>
            </button>
            <span
              className="mono hidden max-w-[26ch] shrink-0 truncate md:inline-block"
              title={project.title}
            >
              Projects / <span className="text-fg">{project.title}</span>
            </span>
            <span className="mono min-w-0 flex-1 truncate text-xs text-fg md:hidden" title={project.title}>
              {project.title}
            </span>

            <div className="ml-auto flex shrink-0 items-center gap-2">
            <Tag tone={statusTone[project.status]}>{statusLabel[project.status]}</Tag>
            {canEdit && project.status === "awaiting-approval" && (
              <Button size="sm" onClick={() => approve.mutate()} loading={approve.isPending}>
                Approve
              </Button>
            )}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                aria-label="Project actions"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                title="Project actions"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex h-8 w-8 items-center justify-center border border-line bg-panel-2 text-muted transition-colors hover:border-pink hover:text-fg"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
                </svg>
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  aria-label="Project actions"
                  className="absolute right-0 top-full z-30 mt-1 w-48 border border-line bg-panel py-1 shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      openTab("logs");
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-fg transition-colors hover:bg-panel-2"
                  >
                    See logs
                    <span className="ml-auto font-mono text-[10px] text-muted">{log.length}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      openTab("share");
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-fg transition-colors hover:bg-panel-2"
                  >
                    Share &amp; comments
                    <span className="ml-auto font-mono text-[10px] text-muted">
                      {bundle.comments.length}
                    </span>
                  </button>
                  {canEdit && project.status === "awaiting-approval" && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        approve.mutate();
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-fg transition-colors hover:bg-panel-2"
                    >
                      Approve library
                    </button>
                  )}
                  {role === "owner" && (
                    <>
                      <div className="my-1 border-t border-line" />
                      <button
                        type="button"
                        role="menuitem"
                        disabled={remove.isPending}
                        onClick={() => {
                          setMenuOpen(false);
                          if (window.confirm(`Delete “${project.title}”? This cannot be undone.`))
                            remove.mutate();
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-ember transition-colors hover:bg-ember/10 disabled:opacity-50"
                      >
                        Delete project
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
          </div>
          <nav
            aria-label="Workspace stages"
            className="hidden border-t border-line/70 px-5 py-2 xl:block"
          >
            <div className="mx-auto flex w-max max-w-full items-stretch gap-x-4 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {stages.map((group) => (
                <div
                  key={group.stage}
                  className="flex shrink-0 flex-col gap-1 border-l border-line pl-4 first:border-l-0 first:pl-0"
                >
                  <span className="label text-[10px] leading-none text-muted">{group.stage}</span>
                  <div className="flex items-center gap-0.5">
                    {group.tabs.map((tabId) => {
                      const t = tabById.get(tabId);
                      return t ? renderTab(t) : null;
                    })}
                  </div>
                </div>
              ))}
            </div>
          </nav>
          {navOpen && (
            <div
              id="workspace-nav-panel"
              className="max-h-[60vh] overflow-y-auto border-t border-line bg-panel px-4 py-3 xl:hidden"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                {stages.map((group) => (
                  <div key={group.stage}>
                    <p className="label text-[10px] leading-none text-muted">{group.stage}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      {group.tabs.map((tabId) => {
                        const t = tabById.get(tabId);
                        return t ? renderTab(t, true) : null;
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <main id="main" tabIndex={-1} className="flex flex-1 flex-col focus:outline-none">
        <header className="px-4 pb-5 pt-6 sm:px-6 sm:pt-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="label">
                Research project · runtime {project.runtime}
                {project.status === "failed" ? " · failed" : ""}
              </p>
              <h1 className="mt-2 max-w-4xl break-words text-3xl font-normal tracking-[-0.035em] sm:text-4xl md:text-6xl">
                {project.title}
              </h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-muted">{project.question}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {role !== "owner" && <Tag tone="acid">Shared with you · {role}</Tag>}
              {review && <Tag tone="mint">Review ready</Tag>}
              {monitor?.active && <Tag tone="lilac">Monitor active</Tag>}
              {papers.some((p) => p.fromMonitor) && <Tag tone="pink">New papers</Tag>}
            </div>
          </div>

          <MetaRow
            className="mt-6"
            items={[
              { label: "Papers", value: papers.length },
              { label: "Analysed", value: `${analyzed}/${total}` },
              { label: "Themes", value: themes || "—" },
              {
                label: "Consensus",
                value: consensus == null ? "—" : consensus.toFixed(2),
              },
              { label: "Review", value: review ? review.variant : "—" },
              { label: "Updated", value: new Date(project.updatedAt).toLocaleTimeString() },
            ]}
          />
        </header>

        {(actionError || project.error) && (
          <div className="mx-4 mb-4 border border-ember/40 bg-ember/10 px-4 py-2 text-sm text-ember sm:mx-6" role="alert">
            <div className="flex items-start justify-between gap-3">
              <span>{actionError ?? project.error}</span>
              <button
                type="button"
                className="text-xs text-ember/80 hover:text-ember"
                onClick={() => setActionError(null)}
              >
                dismiss
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 px-4 pb-32 sm:px-6 sm:pb-40">
          {tab === "library" && (
            <LibraryTab
              bundle={bundle}
              onApprove={() => approve.mutate()}
              approving={approve.isPending}
              onUploaded={invalidate}
            />
          )}
          {tab === "explore" && (
            <ExploreTab
              bundle={bundle}
              onIngested={() => {
                setAwaitingIngest(true);
                window.setTimeout(() => setAwaitingIngest(false), 45_000);
                invalidate();
              }}
              onApprove={() => approve.mutate()}
              approving={approve.isPending}
            />
          )}
          {tab === "screen" && <ScreeningTab bundle={bundle} onChanged={invalidate} />}
          {tab === "evidence" && <EvidenceTab bundle={bundle} />}
          {tab === "gaps" && <GapsTab bundle={bundle} />}
          {tab === "review" && (
            <ReviewTab
              bundle={bundle}
              onRate={(r) => rate.mutate(r)}
              rating={rate.isPending}
              onChanged={invalidate}
            />
          )}
          {tab === "memory" && (
            <MemoryTab
              bundle={bundle}
              onNote={(input) => note.mutate(input)}
              noting={note.isPending}
            />
          )}
          {tab === "monitor" && (
            <MonitorTab bundle={bundle} onCheck={() => check.mutate()} checking={check.isPending} />
          )}
          {tab === "data" && <DataTab bundle={bundle} onUploaded={invalidate} />}
          {tab === "figures" && <FiguresTab bundle={bundle} onChanged={invalidate} />}
          {tab === "paper" && (
            <PaperTab
              bundle={bundle}
              onWrite={() => writePaper.mutate()}
              writing={writePaper.isPending || project.status === "writing"}
              onChanged={invalidate}
            />
          )}
          {tab === "integrity" && <IntegrityTab bundle={bundle} onChanged={invalidate} />}
          {tab === "team" && <TeamTab bundle={bundle} onChanged={invalidate} />}
          {tab === "share" && <ShareTab bundle={bundle} onChanged={invalidate} />}
          {tab === "logs" && <PipelineTab bundle={bundle} />}
        </div>

        {isRunning(project.status) && (
          <div className="pointer-events-none fixed bottom-20 left-60 z-20 hidden w-72 space-y-3 lg:block">
            <StatusChip
              label={
                project.status === "analyzing"
                  ? `Analysing ${total} papers`
                  : `Pipeline · ${statusLabel[project.status]}`
              }
              meta={
                project.status === "analyzing"
                  ? `${analyzed} of ${total} analysed`
                  : project.status === "awaiting-approval"
                    ? "Waiting for your approval"
                    : `runtime ${project.runtime}`
              }
              tag={statusLabel[project.status]}
              tone={statusTone[project.status]}
            />
          </div>
        )}
        </main>
      </div>
    </RoleProvider>
  );
}
