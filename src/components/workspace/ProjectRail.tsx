"use client";

import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/ui";
import type { Project, ProjectStatus } from "@/lib/schemas";
import { RailFooter } from "./RailFooter";
import { listRefresh } from "./status";
import { useWorkspaceTheme } from "./ThemeProvider";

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
  const { theme, toggle: toggleTheme } = useWorkspaceTheme();
  const [collapsed, setCollapsed] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["projects"] /* shared with the projects page */,
    queryFn: getProjects,
    refetchInterval: (q) => listRefresh(q.state.data?.projects),
  });
  const projects = data?.projects ?? [];

  useEffect(() => {
    setCollapsed(window.localStorage.getItem("klarity.rail.collapsed") === "1");
  }, []);

  // Reserve space for the fixed rail in the workspace layout.
  useEffect(() => {
    const apply = () => {
      const wide = window.matchMedia("(min-width: 1024px)").matches;
      document.documentElement.style.setProperty(
        "--klarity-rail-w",
        collapsed || !wide ? "3.5rem" : "14rem",
      );
    };
    apply();
    window.addEventListener("resize", apply);
    return () => window.removeEventListener("resize", apply);
  }, [collapsed]);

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
        "fixed left-0 top-0 z-30 flex h-dvh max-h-dvh shrink-0 flex-col border-r border-ink/10 bg-paper pb-3 pt-4 transition-[width] duration-200",
        collapsed ? "w-14" : "w-14 lg:w-56",
      )}
    >
      <div
        className={clsx(
          "flex items-center gap-2",
          collapsed ? "flex-col px-2" : "flex-col px-3 lg:flex-row",
        )}
      >
        <Link
          href="/projects"
          aria-label="Klarity projects"
          className={clsx("flex min-w-0 items-center gap-2", !collapsed && "lg:flex-1")}
        >
          <LogoMark className="text-ink" />
          {!collapsed && (
            <span className="hidden truncate text-sm font-bold tracking-[-0.03em] text-ink lg:block">
              Klarity<span className="text-pink">.</span>
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          className="flex h-6 w-6 shrink-0 items-center justify-center text-ink/45 transition-colors hover:bg-ink/5 hover:text-ink"
        >
          {theme === "dark" ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.5 6.5 0 0 0 9.8 9.8Z" />
            </svg>
          )}
        </button>
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="hidden h-6 w-6 shrink-0 items-center justify-center text-ink/40 transition-colors hover:bg-ink/5 hover:text-ink lg:flex"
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
