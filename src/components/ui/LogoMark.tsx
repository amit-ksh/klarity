import clsx from "clsx";
import { useId } from "react";

/**
 * Klarity mark: a bold geometric "K" with a coral-to-pink petal at its heart —
 * knowledge folded into clarity. Mirrors src/app/icon.svg.
 * The letterform uses `currentColor`, so set text colour on the parent
 * (ink on light surfaces, white on dark ones).
 */
export function LogoMark({ className }: { className?: string }) {
  const id = useId();
  const g = (name: string) => `${id}-${name}`;
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={clsx("h-7 w-7 shrink-0", className)}>
      <defs>
        <linearGradient id={g("petal")} x1="16" y1="42" x2="50" y2="12" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FF8E6E" />
          <stop offset=".55" stopColor="#FF6E8F" />
          <stop offset="1" stopColor="#FF3EA5" />
        </linearGradient>
      </defs>
      {/* geometric K */}
      <rect className="logo-k-part" x="8" y="8" width="15" height="48" rx="7.5" fill="currentColor" />
      <path className="logo-k-part" d="M25 31 49 11" stroke="currentColor" strokeWidth="15" strokeLinecap="round" />
      <path className="logo-k-part" d="M25 33 49 53" stroke="currentColor" strokeWidth="15" strokeLinecap="round" />
      {/* petal accent */}
      <path
        className="logo-petal-part"
        d="M17 37C21 22 33 12 50 12C46 29 35 41 17 45Z"
        fill={`url(#${g("petal")})`}
      />
      <path className="logo-petal-facet" d="M17 37 37 26 22 45Z" fill="#FFFFFF" opacity=".26" />
    </svg>
  );
}
