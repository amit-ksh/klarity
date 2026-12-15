"use client";

import { useState } from "react";
import { useAuthUser } from "@/components/auth/AuthProvider";
import { buttonStyles, type ButtonVariant } from "@/components/ui";
import { getPaddle } from "@/lib/paddle-client";

export function UpgradeButton({
  interval,
  children,
  variant = "primary",
  className,
}: {
  interval: "month" | "year";
  children: React.ReactNode;
  variant?: ButtonVariant;
  className?: string;
}) {
  const { user, loading: authLoading } = useAuthUser();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    if (!authLoading && !user) {
      const target = `${window.location.pathname}${window.location.search}`;
      window.location.href = `/sign-in?redirect_url=${encodeURIComponent(target)}`;
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ interval }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        transactionId?: string;
        error?: string;
      };
      if (!res.ok || !data.transactionId) {
        throw new Error(data.error ?? "Checkout is unavailable");
      }

      const paddle = await getPaddle();
      if (!paddle) throw new Error("Paddle is not configured");
      paddle.Checkout.open({
        transactionId: data.transactionId,
        settings: {
          successUrl: `${window.location.origin}/settings?billing=success`,
          variant: "one-page",
        },
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <span className="grid gap-1.5">
      <button
        type="button"
        onClick={start}
        disabled={loading}
        className={buttonStyles({ variant, size: "sm", className })}
      >
        {loading ? "Opening checkout…" : children}
      </button>
      {error && <span className="text-[11px] leading-4 text-ember">{error}</span>}
    </span>
  );
}
