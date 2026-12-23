"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * Dates in the reader's own language and time zone. The server knows neither, so it writes
 * US English in UTC, and the browser changes that once the page has taken over.
 */
export function useLocalDates() {
  const here = useSyncExternalStore(never, () => true, () => false);
  const locale = here ? undefined : "en-US";
  const timeZone = here ? undefined : "UTC";
  return {
    date: (iso: string) => new Date(iso).toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric", timeZone }),
    dateTime: (iso: string) =>
      new Date(iso).toLocaleString(locale, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone }),
  };
}
