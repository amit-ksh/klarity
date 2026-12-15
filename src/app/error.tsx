"use client";

import { useEffect } from "react";
import { Button, EmptyState } from "@/components/ui";
import { trackException } from "@/lib/analytics";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    trackException(error, { surface: "route", digest: error.digest ?? null });
  }, [error]);

  return (
    <div className="mx-auto max-w-xl px-6 py-20">
      <EmptyState
        title="Something went wrong"
        description={error.message || "An unexpected error occurred."}
        action={<Button onClick={reset}>Try again</Button>}
      />
    </div>
  );
}
