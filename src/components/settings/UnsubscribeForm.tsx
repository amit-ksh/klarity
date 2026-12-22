"use client";

import { useState } from "react";
import { Button } from "@/components/ui";

export function UnsubscribeForm({ token }: { token: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  if (state === "done") {
    return (
      <p className="text-sm leading-6 text-fg" role="status">
        Done. You won&apos;t get any more emails. You can turn them back on in Settings.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <Button
        className="w-full"
        loading={state === "busy"}
        onClick={async () => {
          setState("busy");
          const res = await fetch(`/api/notifications/unsubscribe?t=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => null);
          setState(res?.ok ? "done" : "error");
        }}
      >
        Unsubscribe from all emails
      </Button>
      {state === "error" && (
        <p className="text-xs leading-5 text-ember" role="alert">
          This link didn&apos;t work. Sign in and turn emails off in Settings instead.
        </p>
      )}
    </div>
  );
}
