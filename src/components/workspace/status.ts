import type { ProjectStatus } from "@/lib/schemas";
import type { TagTone } from "@/components/ui";

export const statusTone: Record<ProjectStatus, TagTone> = {
  queued: "lilac",
  discovering: "lilac",
  analyzing: "lilac",
  "awaiting-approval": "acid",
  synthesizing: "pink",
  writing: "pink",
  ready: "mint",
  failed: "ember",
};

export const statusLabel: Record<ProjectStatus, string> = {
  queued: "Queued",
  discovering: "Discovering",
  analyzing: "Analysing",
  "awaiting-approval": "Awaiting approval",
  synthesizing: "Synthesising",
  writing: "Writing",
  ready: "Ready",
  failed: "Failed",
};

export const isRunning = (status: ProjectStatus) =>
  !["ready", "failed"].includes(status);

/** How often to reload the project list: closely while a pipeline works, rarely otherwise. */
export const listRefresh = (projects: { status: ProjectStatus }[] | undefined) =>
  projects?.some((p) => isRunning(p.status) && p.status !== "awaiting-approval") ? 3_000 : 30_000;

export const formatTime = (iso: string | null | undefined) => {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

export const formatDateTime = (iso: string | null | undefined) => {
  if (!iso) return "—";
  return new Date(iso).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};
