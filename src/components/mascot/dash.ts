/**
 * Dash behaviour model shared by the 3D mascot and the assistant launcher.
 *
 * One primary activity plays at a time. Priority (highest first):
 *   5  user interaction (click / keyboard activation)
 *   4  workflow reaction or assistant state
 *   3  persistent product mood (project status)
 *   2  hover / focus acknowledgement
 *   1  autonomous activity
 */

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

export const DASH_ACTIVITY_PRIORITY = {
  autonomous: 1,
  hover: 2,
  mood: 3,
  workflow: 4,
  interaction: 5,
} as const;

/** One-shot durations in ms. `thinking` is persistent when driven by a mood prop. */
export const DASH_ACTIVITY_MS: Record<DashActivity, number> = {
  idle: 0,
  curious: 2200,
  happy: 1200,
  thinking: 2400,
  sleepy: 3600,
  boba: 4600,
  wave: 2100,
  stretch: 2900,
  celebrate: 1900,
  concerned: 2300,
};

/** Weighted autonomous pool. `celebrate` is deliberately rare. */
export const DASH_AUTONOMOUS_POOL: { activity: DashActivity; weight: number }[] = [
  { activity: "boba", weight: 3 },
  { activity: "curious", weight: 2.5 },
  { activity: "stretch", weight: 2 },
  { activity: "wave", weight: 2 },
  { activity: "sleepy", weight: 1.2 },
  { activity: "thinking", weight: 1 },
  { activity: "celebrate", weight: 0.5 },
];

export const DASH_ACTIVITY_EVENT = "klarity:dash-activity";

export type DashActivityEventDetail = {
  activity: DashActivity;
  /** Override one-shot duration (ms). 0 = persistent until replaced. */
  duration?: number;
  priority?: number;
};

/** Trigger a Dash reaction from anywhere in the app (workflow events, assistant state). */
export function emitDashActivity(activity: DashActivity, detail: Omit<DashActivityEventDetail, "activity"> = {}) {
  if (typeof window === "undefined" || activity === "idle") return;
  window.dispatchEvent(
    new CustomEvent<DashActivityEventDetail>(DASH_ACTIVITY_EVENT, {
      detail: { activity, ...detail },
    }),
  );
}

export function subscribeDashActivity(handler: (detail: DashActivityEventDetail) => void) {
  if (typeof window === "undefined") return () => {};
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<DashActivityEventDetail>).detail;
    if (detail?.activity) handler(detail);
  };
  window.addEventListener(DASH_ACTIVITY_EVENT, listener);
  return () => window.removeEventListener(DASH_ACTIVITY_EVENT, listener);
}

/** Map a project status to the persistent mood Dash should hold while it is true. */
export function moodForStatus(status: string | null | undefined): DashActivity {
  switch (status) {
    case "queued":
    case "discovering":
    case "analyzing":
    case "synthesizing":
    case "writing":
      return "thinking";
    case "awaiting-approval":
      return "curious";
    default:
      return "idle";
  }
}
