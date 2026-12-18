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
  | "reading"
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

/**
 * One-shot durations in ms. Mood-driven activities (`reading`, `thinking`,
 * `curious`) are persistent until the mood changes.
 */
export const DASH_ACTIVITY_MS: Record<DashActivity, number> = {
  idle: 0,
  curious: 2300,
  happy: 1300,
  thinking: 2800,
  sleepy: 4000,
  boba: 5200,
  reading: 7000,
  wave: 2400,
  stretch: 4000,
  celebrate: 2100,
  concerned: 2500,
};

/** Weighted autonomous pool. `celebrate` is deliberately rare. */
export const DASH_AUTONOMOUS_POOL: { activity: DashActivity; weight: number }[] = [
  { activity: "boba", weight: 3 },
  { activity: "reading", weight: 2.2 },
  { activity: "curious", weight: 2 },
  { activity: "stretch", weight: 1.6 },
  { activity: "wave", weight: 1.6 },
  { activity: "sleepy", weight: 1.2 },
  { activity: "thinking", weight: 1 },
  { activity: "celebrate", weight: 0.4 },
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
      // Dash sets the boba down and reads along while the pipeline works.
      return "reading";
    case "awaiting-approval":
      return "curious";
    default:
      return "idle";
  }
}
