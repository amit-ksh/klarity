"use client";

import { useEffect, type ReactNode } from "react";
import { startAnalytics } from "@/lib/analytics";
import { whenIdle } from "@/lib/when-idle";

/** Counts page views, once the page itself has finished loading. */
export function AnalyticsProvider({ children }: { children: ReactNode }) {
  useEffect(() => whenIdle(() => void startAnalytics()?.catch(() => undefined)), []);
  return <>{children}</>;
}
