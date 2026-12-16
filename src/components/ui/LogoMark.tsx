import clsx from "clsx";
import { useId } from "react";

/**
 * Klarity mark: a four-point sparkle whose arms converge on one bright centre —
 * many papers focused into one clear answer. Mirrors src/app/icon.svg.
 */
export function LogoMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={clsx("h-7 w-7 shrink-0", className)}>
      <defs>
        <linearGradient id={id} x1="10" y1="6" x2="54" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FF7AC0" />
          <stop offset=".5" stopColor="#FF3EA5" />
          <stop offset="1" stopColor="#8B5CF6" />
        </linearGradient>
      </defs>
      <path
        d="M32 6C34.2 21.6 42.4 29.8 58 32C42.4 34.2 34.2 42.4 32 58C29.8 42.4 21.6 34.2 6 32C21.6 29.8 29.8 21.6 32 6Z"
        transform="rotate(-9 32 32)"
        fill={`url(#${id})`}
        stroke={`url(#${id})`}
        strokeWidth="3"
        strokeLinejoin="round"
      />
    </svg>
  );
}
