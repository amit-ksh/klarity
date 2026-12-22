"use client";

import posthog from "posthog-js";
import { PostHogProvider } from "posthog-js/react";
import { useEffect, type ReactNode } from "react";

/** Share and invite tokens grant access, so strip them from URLs, encoded redirects included. */
const redact = (value: unknown) =>
  typeof value === "string" ? value.replace(/((?:\/|%2F)(?:invite|share)(?:\/|%2F)|unsubscribe\?t=)[\w-]+/gi, "$1[token]") : value;
const redactAll = (props: Record<string, unknown> | undefined) => {
  for (const key of Object.keys(props ?? {})) props![key] = redact(props![key]);
};

/**
 * Privacy-first PostHog setup:
 * - no autocapture, no session recording, no text masking needed because nothing
 *   beyond explicit events is sent;
 * - anonymous profiles only (`identified_only`), so no PII is collected;
 * - a no-op when NEXT_PUBLIC_POSTHOG_KEY is not configured.
 */
export function AnalyticsProvider({ children }: { children: ReactNode }) {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com";

  useEffect(() => {
    if (!key) return;
    posthog.init(key, {
      api_host: host,
      capture_pageview: "history_change",
      autocapture: false,
      person_profiles: "identified_only",
      disable_session_recording: true,
      respect_dnt: true,
      persistence: "localStorage+cookie",
      before_send: (event) => {
        redactAll(event?.properties);
        redactAll(event?.$set);
        redactAll(event?.$set_once);
        return event;
      },
    });
  }, [key, host]);

  if (!key) return <>{children}</>;
  return <PostHogProvider client={posthog}>{children}</PostHogProvider>;
}
