"use client";

import type { PostHog } from "posthog-js";

export type AnalyticsProps = Record<string, string | number | boolean | null | undefined>;

const enabled = () => typeof window !== "undefined" && Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY);

/** Share and invite tokens grant access, so strip them from URLs, encoded redirects included. */
const redact = (value: unknown) =>
  typeof value === "string" ? value.replace(/((?:\/|%2F)(?:invite|share)(?:\/|%2F)|unsubscribe\?t=)[\w-]+/gi, "$1[token]") : value;
const redactAll = (props: Record<string, unknown> | undefined) => {
  for (const key of Object.keys(props ?? {})) props![key] = redact(props![key]);
};

let client: Promise<PostHog> | null = null;

/**
 * Privacy-first PostHog setup, downloaded when it is first needed so it never holds up a page:
 * - no autocapture, no session recording, no surveys: only explicit events are sent;
 * - anonymous profiles only (`identified_only`), so no PII is collected;
 * - a no-op when NEXT_PUBLIC_POSTHOG_KEY is not configured.
 */
export function startAnalytics(): Promise<PostHog> | null {
  if (!enabled()) return null;
  return (client ??= import("posthog-js").then(({ default: posthog }) => {
    posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY!, {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com",
      capture_pageview: "history_change",
      autocapture: false,
      person_profiles: "identified_only",
      disable_session_recording: true,
      disable_surveys: true,
      respect_dnt: true,
      persistence: "localStorage+cookie",
      before_send: (event) => {
        redactAll(event?.properties);
        redactAll(event?.$set);
        redactAll(event?.$set_once);
        return event;
      },
    });
    return posthog;
  }));
}

/** An ad blocker may refuse the script; that must not become an error of its own. */
const send = (fn: (posthog: PostHog) => void) => void startAnalytics()?.then(fn).catch(() => undefined);

/** Capture a product event. Never pass research questions, notes or other PII. */
export function track(event: string, props?: AnalyticsProps) {
  send((posthog) => posthog.capture(event, props));
}

/** Capture an exception for error tracking. */
export function trackException(error: unknown, context?: AnalyticsProps) {
  send((posthog) => posthog.captureException(error, context));
}
