import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "../../styles/dash-mascot.css";

export type DashActivity =
  | "idle"
  | "curious"
  | "happy"
  | "thinking"
  | "sleepy"
  | "boba"
  | "wave"
  | "stretch"
  | "celebrate"
  | "concerned";

export type DashMascotProps = {
  /** Existing Klarity assistant launcher action. */
  onActivate: () => void;
  /** Map states to artwork/animation URLs from the real Dash source assets. */
  assets: Partial<Record<DashActivity, string>>;
  /** Connect this to real application state; do not invent workflow progress. */
  mood?: DashActivity;
  /** Disable autonomous activities when the assistant is open or mascot is not available. */
  paused?: boolean;
  /** Optional activity event for analytics/debugging. */
  onActivityChange?: (activity: DashActivity) => void;
  label?: string;
  className?: string;
};

const AUTONOMOUS: DashActivity[] = [
  "boba",
  "curious",
  "wave",
  "stretch",
  "sleepy",
  "thinking",
];

const ACTIVITY_DURATION_MS: Partial<Record<DashActivity, number>> = {
  boba: 3600,
  curious: 1900,
  wave: 1600,
  stretch: 2300,
  sleepy: 2800,
  thinking: 2100,
  happy: 1300,
  celebrate: 1800,
  concerned: 1800,
};

const randomBetween = (min: number, max: number) =>
  Math.floor(min + Math.random() * (max - min));

export function DashMascot({
  onActivate,
  assets,
  mood,
  paused = false,
  onActivityChange,
  label = "Open Dash assistant",
  className = "",
}: DashMascotProps) {
  const [activity, setActivity] = useState<DashActivity>("idle");
  const [hovered, setHovered] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastActivityRef = useRef<DashActivity>("idle");
  const activityRef = useRef<DashActivity>("idle");

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const transitionTo = useCallback(
    (next: DashActivity) => {
      activityRef.current = next;
      lastActivityRef.current = next;
      setActivity(next);
      onActivityChange?.(next);
    },
    [onActivityChange],
  );

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);

  // Explicit product mood outranks autonomous activities.
  useEffect(() => {
    if (!mood) return;
    clearTimer();
    transitionTo(mood);
    if (mood !== "idle") {
      timerRef.current = setTimeout(() => {
        if (!paused && !mood) transitionTo("idle");
      }, ACTIVITY_DURATION_MS[mood] ?? 1800);
    }
    return clearTimer;
  }, [mood, paused, clearTimer, transitionTo]);

  // A curated, cooldown-based autonomous activity loop.
  useEffect(() => {
    clearTimer();
    if (paused || mood || reducedMotion || hovered) {
      if (!mood) transitionTo("idle");
      return clearTimer;
    }

    const scheduleNext = () => {
      timerRef.current = setTimeout(() => {
        const candidates = AUTONOMOUS.filter(
          (candidate) => candidate !== lastActivityRef.current,
        );
        const next = candidates[randomBetween(0, candidates.length)];
        transitionTo(next);
        timerRef.current = setTimeout(() => {
          transitionTo("idle");
          scheduleNext();
        }, ACTIVITY_DURATION_MS[next] ?? 1800);
      }, randomBetween(9000, 18000));
    };

    transitionTo("idle");
    scheduleNext();
    return clearTimer;
  }, [paused, mood, reducedMotion, hovered, clearTimer, transitionTo]);

  useEffect(() => clearTimer, [clearTimer]);

  const imageSrc = useMemo(
    () => assets[activity] || assets.idle,
    [assets, activity],
  );

  const handlePointerEnter = () => {
    setHovered(true);
    clearTimer();
    if (!paused && !mood && !reducedMotion) transitionTo("curious");
  };

  const handlePointerLeave = () => {
    setHovered(false);
    if (!mood) transitionTo("idle");
  };

  const handleActivate = () => {
    clearTimer();
    if (!reducedMotion) transitionTo("happy");
    onActivate();
  };

  return (
    <button
      type="button"
      className={`dash-mascot ${className}`}
      data-activity={activity}
      data-hovered={hovered ? "true" : "false"}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onFocus={() => !reducedMotion && transitionTo("curious")}
      onBlur={() => !mood && transitionTo("idle")}
      onClick={handleActivate}
      aria-label={label}
    >
      {imageSrc ? (
        <img className="dash-mascot__art" src={imageSrc} alt="" draggable={false} />
      ) : (
        <span className="dash-mascot__asset-placeholder" aria-hidden="true">
          Add Dash artwork
        </span>
      )}
      <span className="sr-only" aria-live="polite">
        {activity === "idle" ? "Dash is resting" : `Dash is ${activity}`}
      </span>
    </button>
  );
}

export default DashMascot;
