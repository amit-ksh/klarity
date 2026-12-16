"use client";

import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/ui";
import type { Project, ProjectStatus } from "@/lib/schemas";
import { RailFooter } from "./RailFooter";

type ProjectListItem = Project & { paperCount: number; analyzed: number };

const dot: Record<ProjectStatus, string> = {
  queued: "bg-lilac",
  discovering: "bg-lilac",
  analyzing: "bg-lilac",
  "awaiting-approval": "bg-acid",
  synthesizing: "bg-pink",
  writing: "bg-pink",
  ready: "bg-mint",
  failed: "bg-ember",
};

const initials = (title: string) =>
  title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

async function getProjects(): Promise<{ projects: ProjectListItem[] }> {
  const res = await fetch("/api/projects");
  if (!res.ok) throw new Error("Could not load projects");
  return res.json();
}

export function ProjectRail() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["rail-projects"],
    queryFn: getProjects,
    refetchInterval: 5_000,
  });
  const projects = data?.projects ?? [];

  useEffect(() => {
    setCollapsed(window.localStorage.getItem("klarity.rail.collapsed") === "1");
  }, []);

  function toggle() {
    setCollapsed((value) => {
      const next = !value;
      window.localStorage.setItem("klarity.rail.collapsed", next ? "1" : "0");
      return next;
    });
  }

  return (
    <aside
      className={clsx(
        "sticky top-0 flex h-dvh max-h-dvh shrink-0 self-start flex-col bg-paper pb-3 pt-4 transition-[width] duration-200",
        collapsed ? "w-14" : "w-14 lg:w-56",
      )}
    >
      <div className={clsx("flex items-center gap-2", collapsed ? "flex-col px-2" : "px-3")}>
        <Link
          href="/projects"
          aria-label="Klarity projects"
          className={clsx("flex min-w-0 items-center gap-2", !collapsed && "flex-1")}
        >
          <LogoMark />
          {!collapsed && (
            <span className="hidden truncate text-sm font-semibold tracking-tight text-ink lg:block">
              Klarity
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={clsx(
            "hidden h-6 w-6 shrink-0 items-center justify-center text-ink/40 transition-colors hover:bg-ink/5 hover:text-ink lg:flex",
            !collapsed && "ml-auto",
          )}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            {collapsed ? <path d="M6 3l5 5-5 5" /> : <path d="M10 3L5 8l5 5" />}
          </svg>
        </button>
      </div>

      <nav className="mt-4 flex min-h-0 w-full flex-1 flex-col gap-0.5 overflow-y-auto px-2">
        <Link
          href="/projects"
          title="New project"
          aria-label="New project"
          className={clsx(
            "mb-2 flex items-center gap-2 border border-ink/15 bg-white/60 px-2 py-1.5 text-xs font-medium text-ink transition-colors hover:border-pink hover:bg-white",
            collapsed ? "justify-center" : "justify-center lg:justify-start",
          )}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
            <path d="M8 2v12M2 8h12" />
          </svg>
          <span className={clsx("truncate", collapsed ? "hidden" : "hidden lg:block")}>
            New project
          </span>
        </Link>
        <p className={clsx("label px-2 pb-1 text-ink/40", collapsed ? "hidden" : "hidden lg:block")}>
          Projects
        </p>
        {isLoading && (
          <p className={clsx("text-[11px] text-ink/40", collapsed ? "text-center" : "px-2")}>…</p>
        )}
        {!isLoading && projects.length === 0 && (
          <p
            className={clsx(
              "text-[11px] leading-4 text-ink/40",
              collapsed ? "hidden" : "hidden px-2 lg:block",
            )}
          >
            No projects yet
          </p>
        )}
        {projects.map((project) => {
          const active = pathname === `/projects/${project.id}`;
          return (
            <Link
              key={project.id}
              href={`/projects/${project.id}`}
              title={project.title}
              className={clsx(
                "flex items-center gap-2 px-2 py-1.5 text-xs transition-colors",
                active
                  ? "bg-ink/10 font-medium text-ink"
                  : "text-ink/65 hover:bg-ink/5 hover:text-ink",
              )}
            >
              <span
                aria-hidden
                className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", dot[project.status])}
              />
              <span className={clsx("min-w-0 truncate", collapsed ? "hidden" : "hidden lg:block")}>
                {project.title}
              </span>
              <span
                className={clsx(
                  "font-mono text-[10px]",
                  collapsed ? "block" : "lg:hidden",
                )}
              >
                {initials(project.title)}
              </span>
            </Link>
          );
        })}
      </nav>
      <RailFooter collapsed={collapsed} />
    </aside>
  );
}
