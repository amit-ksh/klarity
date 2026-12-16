import clsx from "clsx";
import type { ReactNode } from "react";
import { LogoMark } from "./LogoMark";

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

/** Empty / waiting state with the Klarity mark, used across the workspace tabs. */
export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={clsx(
        "relative flex flex-col items-center gap-5 border border-line bg-panel px-4 py-12 text-center sm:px-6 sm:py-14",
        className,
      )}
    >
      <LogoMark className="animate-breathe h-14 w-14 text-fg opacity-80" />
      <div>
        <h3 className="text-xl font-medium tracking-tight text-fg">{title}</h3>
        {description && <p className="mx-auto mt-1.5 max-w-sm text-sm leading-6 text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
