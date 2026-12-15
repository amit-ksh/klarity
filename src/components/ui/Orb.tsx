import clsx from "clsx";
import type { CSSProperties } from "react";

export type OrbTone = "brand" | "mint" | "ember" | "violet" | "acid";
export type OrbSize = "sm" | "md" | "lg" | "hero";

const tones: Record<OrbTone, { core: string; mid: string; rim: string }> = {
  brand: { core: "var(--color-blood)", mid: "#e0262f", rim: "var(--color-ember)" },
  mint: { core: "#5fd3a3", mid: "var(--color-mint)", rim: "#2f8f6d" },
  ember: { core: "#ff7a3d", mid: "var(--color-ember)", rim: "#b3001b" },
  violet: { core: "#6d3bd4", mid: "var(--color-violet)", rim: "#c084fc" },
  acid: { core: "#c8d92f", mid: "var(--color-acid)", rim: "#6f7a1a" },
};

const sizes: Record<OrbSize, { box: string; blur: string }> = {
  sm: { box: "h-10 w-10", blur: "3px" },
  md: { box: "h-24 w-24", blur: "10px" },
  lg: { box: "h-40 w-40", blur: "18px" },
  hero: { box: "h-64 w-64 md:h-80 md:w-80", blur: "30px" },
};

export interface OrbProps {
  size?: OrbSize;
  tone?: OrbTone;
  /** slow drift loop (brand / empty states) */
  animate?: boolean;
  /** breathing pulse while an LLM step runs */
  pulse?: boolean;
  className?: string;
  style?: CSSProperties;
}

/** Blurred radial-gradient orb from the reRelay mark. Purely decorative. */
export function Orb({ size = "md", tone = "brand", animate = true, pulse = false, className, style }: OrbProps) {
  const t = tones[tone];
  const s = sizes[size];
  return (
    <span
      aria-hidden
      className={clsx(
        "orb block shrink-0",
        s.box,
        animate && !pulse && "motion-safe:animate-orb",
        pulse && "motion-safe:animate-breathe",
        className,
      )}
      style={
        {
          "--orb-core": t.core,
          "--orb-mid": t.mid,
          "--orb-rim": t.rim,
          "--orb-blur": s.blur,
          ...style,
        } as CSSProperties
      }
    />
  );
}
