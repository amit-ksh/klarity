"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Project, ProjectStatus } from "@/lib/schemas";
import { track } from "@/lib/analytics";
import {
  Button,
  EmptyState,
  Logo,
  MetaRow,
  Panel,
  Tag,
  buttonStyles,
  type TagTone,
} from "@/components/ui";

type ProjectListItem = Project & { paperCount: number; analyzed: number };

const statusTone: Record<ProjectStatus, TagTone> = {
  queued: "lilac",
  discovering: "lilac",
  analyzing: "lilac",
  "awaiting-approval": "acid",
  synthesizing: "pink",
  writing: "pink",
  ready: "mint",
  failed: "ember",
};

const statusLabel: Record<ProjectStatus, string> = {
  queued: "Queued",
  discovering: "Discovering",
  analyzing: "Analysing",
  "awaiting-approval": "Awaiting approval",
  synthesizing: "Synthesising",
  writing: "Writing",
  ready: "Ready",
  failed: "Failed",
};

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

const inputClass =
  "w-full border border-line bg-panel-2 px-3 text-sm text-fg placeholder:text-muted transition-colors focus:border-pink focus:outline-none";

export default function ProjectsPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [question, setQuestion] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const projects = useQuery({
    queryKey: ["projects"],
    queryFn: () => json<{ projects: ProjectListItem[] }>("/api/projects"),
    refetchInterval: 3_000,
  });

  const create = useMutation({
    mutationFn: (input: { title: string; question: string }) =>
      json<{ project: Project }>("/api/projects", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: async ({ project }) => {
      track("project_created", { projectId: project.id });
      setTitle("");
      setQuestion("");
      setFormError(null);
      await qc.invalidateQueries({ queryKey: ["projects"] });
      router.push(`/projects/${project.id}`);
    },
    onError: (e: Error) => setFormError(e.message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => json<{ ok: true }>(`/api/projects/${id}`, { method: "DELETE" }),
    onSuccess: (_data, id) => {
      track("project_deleted", { projectId: id });
      return qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (create.isPending) return;
    setFormError(null);
    create.mutate({ title: title.trim(), question: question.trim() });
  }

  return (
    <div className="min-h-screen bg-ink">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-ink/90 px-6 py-3 backdrop-blur">
        <Link href="/" aria-label="Klarity home">
          <Logo />
        </Link>
        <nav className="flex items-center gap-4">
          <Link href="/design" className="text-sm text-muted transition-colors hover:text-fg">
            Design system
          </Link>
          <Link href="/" className="text-sm text-muted transition-colors hover:text-fg">
            Home
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="relative mb-8 overflow-hidden">
          <p className="label">Workspace</p>
          <h1 className="mt-2 text-4xl font-medium tracking-tight md:text-5xl">Research projects</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-muted">
            One question in, a living review out. Each project discovers papers, analyses them, and
            waits for your approval before synthesising the evidence.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
          <Panel
            title="New project"
            subtitle="One question in. A living review out."
            className="h-fit! self-start lg:sticky lg:top-20"
          >
            <form onSubmit={submit} className="space-y-4">
              <div>
                <label htmlFor="project-title" className="label mb-1.5 block">
                  Project name
                </label>
                <input
                  id="project-title"
                  className={`${inputClass} h-10`}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Microplastics & neuroinflammation"
                  maxLength={120}
                  required
                  minLength={3}
                />
              </div>
              <div>
                <label htmlFor="project-question" className="label mb-1.5 block">
                  Research question
                </label>
                <textarea
                  id="project-question"
                  className={`${inputClass} resize-y py-2.5`}
                  rows={5}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Does chronic microplastic exposure drive neuroinflammation in mammalian models?"
                  maxLength={600}
                  required
                  minLength={12}
                />
                <p className="mt-1 text-[11px] text-muted">
                  Be specific: the question is what discovery searches for.
                </p>
              </div>

              {formError && (
                <p className="border border-ember/40 bg-ember/10 px-3 py-2 text-xs text-ember" role="alert">
                  {formError}
                </p>
              )}

              <Button type="submit" loading={create.isPending} className="w-full">
                {create.isPending ? "Starting pipeline" : "Start research"}
              </Button>
              <p className="text-[11px] leading-5 text-muted">
                Papers are discovered from OpenAlex, with arXiv as the fallback. The pipeline runs
                durably on Inngest when configured, otherwise in-process.
              </p>
            </form>
          </Panel>

          <div className="space-y-4">
            {projects.isLoading && (
              <div className="border border-line bg-panel px-4 py-10 text-center text-sm text-muted">
                Loading projects…
              </div>
            )}

            {projects.error && (
              <div className="border border-ember/40 bg-ember/10 px-4 py-3 text-sm text-ember" role="alert">
                {(projects.error as Error).message}
              </div>
            )}

            {projects.data && projects.data.projects.length === 0 && (
              <EmptyState
                title="No projects yet"
                description="Ask your first research question on the left. The pipeline will fill the library and wait for your approval."
              />
            )}

            {projects.data?.projects.map((project) => (
              <article key={project.id} className="panel">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3">
                  <div className="min-w-0">
                    <h2 className="text-xl font-medium tracking-tight text-fg">{project.title}</h2>
                    <p className="mt-1 line-clamp-2 max-w-2xl text-sm leading-6 text-muted">
                      {project.question}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Tag tone={statusTone[project.status]}>{statusLabel[project.status]}</Tag>
                    <Tag tone="outline">{project.runtime}</Tag>
                  </div>
                </div>

                <div className="px-4 py-3">
                  <MetaRow
                    items={[
                      { label: "Papers", value: project.paperCount },
                      { label: "Analysed", value: project.analyzed },
                      { label: "Updated", value: new Date(project.updatedAt).toLocaleTimeString() },
                      { label: "ID", value: <span className="font-mono">{project.id}</span> },
                    ]}
                  />
                </div>

                {project.error && (
                  <p className="border-t border-line px-4 py-2 text-xs text-ember">{project.error}</p>
                )}

                <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
                  <Link
                    href={`/projects/${project.id}`}
                    className={buttonStyles({ variant: "primary", size: "sm" })}
                  >
                    Open workspace
                  </Link>
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={remove.isPending && remove.variables === project.id}
                    onClick={() => {
                      if (window.confirm(`Delete “${project.title}”? This cannot be undone.`))
                        remove.mutate(project.id);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
