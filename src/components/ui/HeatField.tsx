import clsx from "clsx";
import type { ReactNode } from "react";

export type HeatTone = "pink" | "mint" | "ember" | "acid" | "violet" | "lilac";

export interface HeatFieldProps {
  /** 0 → faint, 1 → saturated. Maps to topic density / gap intensity. */
  intensity?: number;
  tone?: HeatTone;
  className?: string;
  children?: ReactNode;
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** Blurred gradient tile (from the "Sting System" reference) for topic density / gap intensity. */
export function HeatField({ intensity = 0.6, tone = "pink", className, children }: HeatFieldProps) {
  const a = clamp(intensity);
  const c = `var(--color-${tone})`;
  return (
    <div className={clsx("relative isolate overflow-hidden border border-line bg-panel", className)}>
      <div
        aria-hidden
        className="absolute inset-0 -z-10"
        style={{
          background: `radial-gradient(65% 75% at 25% 30%, ${c} 0%, transparent 68%), radial-gradient(55% 65% at 78% 72%, ${c} 0%, transparent 70%)`,
          filter: `blur(${10 + a * 26}px)`,
          opacity: 0.18 + a * 0.62,
        }}
      />
      {children != null && <div className="relative p-4">{children}</div>}
    </div>
  );
}
