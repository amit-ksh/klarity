import clsx from "clsx";
import type { ReactNode } from "react";

export interface PanelProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  /** right-aligned header slot, e.g. a Button or Tag */
  action?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

/** Hard-edged dark panel. Separation comes from flat contrast, never shadows. */
export function Panel({ title, subtitle, action, className, bodyClassName, children }: PanelProps) {
  const hasHeader = title != null || subtitle != null || action != null;
  return (
    <section className={clsx("panel flex h-full min-w-0 flex-col", className)}>
      {hasHeader && (
        <header className="flex shrink-0 flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3">
          <div className="min-w-0">
            {title != null && (
              <h2 className="truncate text-xl font-medium tracking-tight text-fg">{title}</h2>
            )}
            {subtitle != null && <p className="mt-0.5 break-words text-xs text-muted">{subtitle}</p>}
          </div>
          {action != null && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className={clsx("min-h-0 min-w-0 flex-1 p-4", bodyClassName)}>{children}</div>
    </section>
  );
}
