"use client";

import { motion, useReducedMotion, type Variants } from "framer-motion";
import type { ReactNode } from "react";

/*
 * Motion language — ease-out only, no bounce. Durations 200–400 ms.
 * Every primitive collapses to a static state when the user prefers reduced motion.
 */

const EASE = "easeOut" as const;

export interface RevealProps {
  children: ReactNode;
  /** seconds */
  delay?: number;
  /** starting offset in px */
  y?: number;
  className?: string;
  once?: boolean;
}

/** Fade + rise as the element scrolls into view. */
export function Reveal({ children, delay = 0, y = 14, className, once = true }: RevealProps) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once, margin: "-60px" }}
      transition={{ duration: 0.4, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04 } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE } },
};

/** Stagger children by 40 ms (pipeline trace, lists of cards). */
export function Stagger({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} variants={container} initial="hidden" animate="show">
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} variants={item}>
      {children}
    </motion.div>
  );
}

export interface TraceRowProps {
  children: ReactNode;
  /** row index; delay = index × 40 ms */
  index?: number;
  className?: string;
}

/** A single pipeline-trace line that slides in from below. */
export function TraceRow({ children, index = 0, className }: TraceRowProps) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      className={className}
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.04, ease: EASE }}
    >
      {children}
    </motion.li>
  );
}

export type EdgeTone = "mint" | "ember" | "acid" | "lilac" | "line";

export interface EdgePathProps {
  d: string;
  tone?: EdgeTone;
  delay?: number;
  className?: string;
}

/** Evidence-graph edge that draws itself with pathLength. */
export function EdgePath({ d, tone = "mint", delay = 0, className }: EdgePathProps) {
  const reduce = useReducedMotion();
  return (
    <motion.path
      d={d}
      fill="none"
      stroke={`var(--color-${tone})`}
      strokeWidth={1.5}
      strokeLinecap="round"
      className={className}
      initial={reduce ? false : { pathLength: 0, opacity: 0 }}
      animate={{ pathLength: 1, opacity: 1 }}
      transition={{ duration: 0.6, delay, ease: EASE }}
    />
  );
}
