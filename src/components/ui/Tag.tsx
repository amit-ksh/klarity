import clsx from "clsx";
import type { ReactNode } from "react";

export type TagTone = "acid" | "mint" | "lilac" | "pink" | "ember" | "neutral" | "outline";

const tones: Record<TagTone, string> = {
  acid: "bg-acid text-ink",
  mint: "bg-mint text-ink",
  lilac: "bg-lilac text-ink",
  pink: "bg-pink text-ink",
  ember: "bg-ember text-ink",
  neutral: "bg-panel-2 text-fg border border-line",
  outline: "border border-line text-muted",
};

export interface TagProps {
  tone?: TagTone;
  /** optional leading glyph, e.g. ⚠ */
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Flat, hard-edged specimen label. */
export function Tag({ tone = "neutral", icon, className, children }: TagProps) {
  return (
    <span className={clsx("tag", tones[tone], className)}>
      {icon != null && (
        <span aria-hidden className="text-[0.9em] leading-none">
          {icon}
        </span>
      )}
      {children}
    </span>
  );
}

export type EvidenceStance = "supports" | "contradicts" | "mixed" | "pending";

/**
 * Evidence semantics are global and must never drift:
 * mint = supports · ember = contradicts · acid = mixed/contested · lilac = pending.
 */
export const stanceTone: Record<EvidenceStance, TagTone> = {
  supports: "mint",
  contradicts: "ember",
  mixed: "acid",
  pending: "lilac",
};

export const stanceLabel: Record<EvidenceStance, string> = {
  supports: "Supports",
  contradicts: "Contradicts",
  mixed: "Mixed",
  pending: "Pending",
};
