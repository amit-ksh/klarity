import clsx from "clsx";
import { useId } from "react";

/**
 * Klarity mark: a four-point sparkle whose arms converge on one bright centre —
 * many papers focused into one clear answer. Mirrors src/app/icon.svg.
 * Layered gradients and a soft bevel give it a polished, dimensional look.
 */
export function LogoMark({ className }: { className?: string }) {
  const id = useId();
  const g = (name: string) => `${id}-${name}`;
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={clsx("h-7 w-7 shrink-0", className)}>
      <defs>
        <linearGradient id={g("front")} x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFA0DA" />
          <stop offset=".38" stopColor="#FF3EA5" />
          <stop offset=".78" stopColor="#B15BF2" />
          <stop offset="1" stopColor="#7C4DE0" />
        </linearGradient>
        <linearGradient id={g("side")} x1="14" y1="10" x2="52" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#B24CE8" />
          <stop offset="1" stopColor="#532B9E" />
        </linearGradient>
        <radialGradient id={g("gloss")} cx=".36" cy=".28" r=".62">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity=".85" />
          <stop offset=".45" stopColor="#FFFFFF" stopOpacity=".28" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
        <filter id={g("shadow")} x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow dx="0" dy="1.6" stdDeviation="1.4" floodColor="#7C3AED" floodOpacity=".38" />
        </filter>
      </defs>

      <g filter={`url(#${g("shadow")})`}>
        {/* dimensional back layer */}
        <path
          d="M32 8.5C34.2 22.6 42 30.4 56 32.5C42 34.6 34.2 42.4 32 56.5C29.8 42.4 22 34.6 8 32.5C22 30.4 29.8 22.6 32 8.5Z"
          transform="rotate(-9 32 32) translate(0.6 1.5)"
          fill={`url(#${g("side")})`}
          stroke={`url(#${g("side")})`}
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        {/* front face */}
        <path
          d="M32 6.5C34.2 21.6 42.4 29.8 57.5 32C42.4 34.2 34.2 42.4 32 57.5C29.8 42.4 21.6 34.2 6.5 32C21.6 29.8 29.8 21.6 32 6.5Z"
          transform="rotate(-9 32 32)"
          fill={`url(#${g("front")})`}
          stroke="#FFFFFF"
          strokeOpacity=".28"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        {/* glossy highlight */}
        <path
          d="M32 6.5C34.2 21.6 42.4 29.8 57.5 32C42.4 34.2 34.2 42.4 32 57.5C29.8 42.4 21.6 34.2 6.5 32C21.6 29.8 29.8 21.6 32 6.5Z"
          transform="rotate(-9 32 32)"
          fill={`url(#${g("gloss")})`}
        />
        {/* bright core + sparkles */}
        <circle cx="30.5" cy="30" r="3.1" fill="#FFFFFF" opacity=".85" />
        <circle cx="47" cy="15.5" r="1.7" fill="#FFFFFF" opacity=".9" />
        <circle cx="16.5" cy="49" r="1.1" fill="#FFFFFF" opacity=".65" />
      </g>
    </svg>
  );
}
