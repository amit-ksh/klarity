"use client";

import posthog from "posthog-js";
import { PostHogProvider } from "posthog-js/react";
import { useEffect, type ReactNode } from "react";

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
    });
  }, [key, host]);

  if (!key) return <>{children}</>;
  return <PostHogProvider client={posthog}>{children}</PostHogProvider>;
}
