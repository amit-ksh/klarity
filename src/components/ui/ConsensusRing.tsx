"use client";

import clsx from "clsx";
import { motion, useReducedMotion } from "framer-motion";

export interface ConsensusRingProps {
  /** share of supporting evidence (0–1, or raw count) */
  support: number;
  /** share of contradicting evidence (0–1, or raw count) */
  contradict: number;
  /** pixel size of the square */
  size?: number;
  /** show the supports/contradicts legend under the ring */
  legend?: boolean;
  className?: string;
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Concentric ring visual (from "Bell Composition") showing the supports vs
 * contradicts share of a theme. Outer ring = supports, inner ring = contradicts.
 */
export function ConsensusRing({ support, contradict, size = 120, legend = true, className }: ConsensusRingProps) {  const reduce = useReducedMotion();
  const total = support + contradict;
  const s = total > 0 ? clamp(support / total) : 0;
  const c = total > 0 ? clamp(contradict / total) : 0;

  const outerR = 42;
  const innerR = 29;
  const outerC = 2 * Math.PI * outerR;
  const innerC = 2 * Math.PI * innerR;

  return (
    <div className={clsx("flex flex-wrap items-center gap-4", className)}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        role="img"
        aria-label={`Consensus: ${Math.round(s * 100)}% supports, ${Math.round(c * 100)}% contradicts`}
        className="shrink-0"
      >
        <circle cx="50" cy="50" r={outerR} fill="none" stroke="var(--color-line)" strokeWidth="5" />
        <circle cx="50" cy="50" r={innerR} fill="none" stroke="var(--color-line)" strokeWidth="3.5" />
        <motion.circle
          cx="50"
          cy="50"
          r={outerR}
          fill="none"
          stroke="var(--color-mint)"
          strokeWidth="5"
          strokeDasharray={outerC}
          transform="rotate(-90 50 50)"
          initial={reduce ? false : { strokeDashoffset: outerC }}
          animate={{ strokeDashoffset: outerC * (1 - s) }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        />
        <motion.circle
          cx="50"
          cy="50"
          r={innerR}
          fill="none"
          stroke="var(--color-ember)"
          strokeWidth="3.5"
          strokeDasharray={innerC}
          transform="rotate(-90 50 50)"
          initial={reduce ? false : { strokeDashoffset: innerC }}
          animate={{ strokeDashoffset: innerC * (1 - c) }}
          transition={{ duration: 0.8, ease: "easeOut", delay: 0.1 }}
        />
        <text
          x="50"
          y="49"
          textAnchor="middle"
          dominantBaseline="middle"
          fill="var(--color-fg)"
          fontSize="15"
          fontWeight="500"
        >
          {Math.round(s * 100)}%
        </text>
        <text x="50" y="62" textAnchor="middle" fill="var(--color-muted)" fontSize="6.5" letterSpacing="1">
          CONSENSUS
        </text>
      </svg>

      {legend && (
        <dl className="space-y-1 text-xs">
          <div className="flex items-center gap-2">
            <span aria-hidden className="h-2 w-2 bg-mint" />
            <dt className="text-muted">Supports</dt>
            <dd className="font-mono text-fg">{Math.round(s * 100)}%</dd>
          </div>
          <div className="flex items-center gap-2">
            <span aria-hidden className="h-2 w-2 bg-ember" />
            <dt className="text-muted">Contradicts</dt>
            <dd className="font-mono text-fg">{Math.round(c * 100)}%</dd>
          </div>
        </dl>
      )}
    </div>
  );
}
