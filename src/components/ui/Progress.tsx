import clsx from "clsx";
import { useId, type ReactNode } from "react";

export type ProgressTone = "pink" | "mint" | "acid" | "ember";

const tones: Record<ProgressTone, string> = {
  pink: "bg-pink",
  mint: "bg-mint",
  acid: "bg-acid",
  ember: "bg-ember",
};

export interface ProgressProps {
  value: number;
  max?: number;
  tone?: ProgressTone;
  /** Also the accessible name. */
  label: ReactNode;
  className?: string;
}

/** Thin hard-edged progress bar for the analysis ledger. */
export function Progress({ value, max = 100, tone = "pink", label, className }: ProgressProps) {
  const id = useId();
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className={clsx("w-full", className)}>
      <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
        <span id={id} className="text-muted">{label}</span>
        <span className="font-mono text-fg">
          {value}/{max}
        </span>
      </div>
      <div
        className="h-1 w-full bg-line"
        role="progressbar"
        aria-labelledby={id}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
      >
        <div
          className={clsx("h-full transition-[width] duration-500 ease-out", tones[tone])}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
