"use client";

import posthog from "posthog-js";

export type AnalyticsProps = Record<string, string | number | boolean | null | undefined>;

const enabled = () => typeof window !== "undefined" && Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY);

/** Capture a product event. Never pass research questions, notes or other PII. */
export function track(event: string, props?: AnalyticsProps) {
  if (!enabled()) return;
  posthog.capture(event, props);
}

/** Capture an exception for error tracking. */
export function trackException(error: unknown, context?: AnalyticsProps) {
  if (!enabled()) return;
  if (typeof posthog.captureException === "function") {
    posthog.captureException(error, context);
    return;
  }
  posthog.capture("$exception", {
    $exception_message: error instanceof Error ? error.message : String(error),
    ...context,
  });
}
