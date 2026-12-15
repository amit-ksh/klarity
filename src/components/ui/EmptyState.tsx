import clsx from "clsx";
import type { ReactNode } from "react";
import { Orb } from "./Orb";

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

/** Empty / waiting state with the brand orb, used across the workspace tabs. */
export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={clsx(
        "relative flex flex-col items-center gap-5 border border-line bg-panel px-6 py-14 text-center",
        className,
      )}
    >
      <Orb size="md" pulse />
      <div>
        <h3 className="text-xl font-medium tracking-tight text-fg">{title}</h3>
        {description && <p className="mx-auto mt-1.5 max-w-sm text-sm leading-6 text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
