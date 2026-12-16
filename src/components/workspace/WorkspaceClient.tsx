"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { ProjectBundle } from "@/lib/schemas";
import { track } from "@/lib/analytics";
import {
  Button,
  EmptyState,
  Logo,
  MetaRow,
  StatusChip,
  Tag,
  buttonStyles,
} from "@/components/ui";
import { DataTab } from "./DataTab";
import { EvidenceTab } from "./EvidenceTab";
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
import { isRunning, statusLabel, statusTone } from "./status";

type Tab =
  | "library"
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
  | "share"
  | "pipeline";

const TAB_IDS: Tab[] = [
  "library",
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
  "share",
  "pipeline",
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
  const queryTab = searchParams.get("tab");
  const [tab, setTab] = useState<Tab>(isTab(queryTab) ? queryTab : "library");
  const [actionError, setActionError] = useState<string | null>(null);

  const query = useQuery<ProjectBundle>({
    queryKey: ["project", id],
    queryFn: () => json<ProjectBundle>(`/api/projects/${id}`),
    retry: false,
    refetchInterval: (q) => {
      const bundle = q.state.data as ProjectBundle | undefined;
      return bundle && !isRunning(bundle.project.status) ? false : 1_500;
    },
  });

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
        <p className="text-sm text-muted">Loading workspace…</p>
      </div>
    );
  }

  if (query.error || !query.data) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20">
        <EmptyState
          title="Project not found"
          description={(query.error as Error | null)?.message ?? "This project may have been deleted."}
          action={
            <Link href="/projects" className={buttonStyles({ variant: "primary" })}>
              Back to projects
            </Link>
          }
        />
      </div>
    );
  }

  const bundle = query.data;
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
    { id: "share", label: "Share", count: bundle.comments.length },
    { id: "pipeline", label: "Pipeline", count: log.length },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-4 border-b border-line bg-ink/90 px-5 py-3 backdrop-blur">
        <Link href="/projects" aria-label="All projects" className="shrink-0">
          <Logo />
        </Link>
        <span className="mono hidden max-w-[26ch] shrink-0 truncate md:inline-block" title={project.title}>
          Projects / <span className="text-fg">{project.title}</span>
        </span>

        <nav className="order-last flex w-full gap-1 overflow-x-auto border-t border-line pt-2 md:order-none md:w-auto md:flex-1 md:justify-center md:border-0 md:pt-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                track("workspace_tab_viewed", { projectId: id, tab: t.id });
                setTab(t.id);
                router.replace(`${pathname}?tab=${t.id}`, { scroll: false });
              }}
              className={`flex h-8 shrink-0 items-center gap-1.5 px-2.5 text-xs transition-colors ${
                tab === t.id
                  ? "bg-panel-2 text-fg"
                  : "text-muted hover:bg-panel hover:text-fg"
              }`}
            >
              {t.label}
              {t.count != null && t.count > 0 && (
                <span className="font-mono text-[10px] text-muted">{t.count}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Tag tone={statusTone[project.status]}>{statusLabel[project.status]}</Tag>
          {project.status === "awaiting-approval" && (
            <Button size="sm" onClick={() => approve.mutate()} loading={approve.isPending}>
              Approve
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              if (window.confirm(`Delete “${project.title}”? This cannot be undone.`)) remove.mutate();
            }}
            loading={remove.isPending}
          >
            Delete
          </Button>
        </div>
      </div>

      <header className="px-6 pb-5 pt-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="label">
              Research project · runtime {project.runtime}
              {project.status === "failed" ? " · failed" : ""}
            </p>
            <h1 className="mt-2 max-w-4xl break-words text-4xl font-normal tracking-[-0.035em] md:text-6xl">
              {project.title}
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-muted">{project.question}</p>
          </div>
          <div className="flex flex-wrap gap-2">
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
        <div className="mx-6 mb-4 border border-ember/40 bg-ember/10 px-4 py-2 text-sm text-ember" role="alert">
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

      <div className="flex-1 px-6 pb-40">
        {tab === "library" && (
          <LibraryTab
            bundle={bundle}
            onApprove={() => approve.mutate()}
            approving={approve.isPending}
            onUploaded={invalidate}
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
            writing={writePaper.isPending}
            onChanged={invalidate}
          />
        )}
        {tab === "integrity" && <IntegrityTab bundle={bundle} onChanged={invalidate} />}
        {tab === "share" && <ShareTab bundle={bundle} onChanged={invalidate} />}
        {tab === "pipeline" && <PipelineTab bundle={bundle} />}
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
    </div>
  );
}
