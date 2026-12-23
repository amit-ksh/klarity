"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button, MetaRow, Panel, Tag } from "@/components/ui";
import { usePrices } from "@/lib/local-prices";
import { PriceNote } from "./PriceNote";
import { UpgradeButton } from "./UpgradeButton";

type BillingState = {
  configured: boolean;
  plan: "free" | "pro";
  subscription: {
    id: string;
    status: string;
    priceId: string | null;
    billingInterval: "month" | "year" | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    scheduledChange: string | null;
  } | null;
  limits: {
    maxProjects: number | null;
    maxPapers: number | null;
    fullText: boolean;
    data: boolean;
    paper: boolean;
    monitor: boolean;
  };
  /** `limit` null means no limit */
  usage: { ai: Usage; projects: Usage };
  email: string | null;
};
type Usage = { used: number; limit: number | null };

async function getBilling(): Promise<BillingState> {
  const res = await fetch("/api/billing");
  if (!res.ok) throw new Error("Could not load billing");
  return res.json();
}

const fmt = (value: string | null) =>
  value ? new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—";

function UsageLine({ usage }: { usage: BillingState["usage"] }) {
  const parts = [
    usage.ai.limit !== null && `${usage.ai.used} of ${usage.ai.limit} AI actions used today`,
    usage.projects.limit !== null && `${usage.projects.used} of ${usage.projects.limit} new projects started this month`,
  ].filter(Boolean);
  if (!parts.length) return null;
  return (
    <p className="text-xs leading-5 text-muted">
      {parts.join(" · ")}. A review or manuscript counts as 10 actions, most others as 1. Times are UTC.
    </p>
  );
}

export function BillingPanel() {
  const prices = usePrices();
  const [paid, setPaid] = useState(false);
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["billing"],
    queryFn: getBilling,
    // Only a payment made a moment ago changes this by itself.
    refetchInterval: (q) => (paid && q.state.data?.plan !== "pro" ? 3_000 : false),
  });
  const [portalError, setPortalError] = useState<string | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("billing") === "success") {
      setPaid(true);
      void refetch();
    }
  }, [refetch]);

  const portal = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error ?? "Could not open the portal");
      return body.url;
    },
    onSuccess: (url) => {
      window.location.href = url;
    },
    onError: (e: Error) => setPortalError(e.message),
  });

  if (isLoading) {
    return (
      <Panel title="Billing" subtitle="Plan and subscription">
        <p className="text-sm text-muted">Loading billing…</p>
      </Panel>
    );
  }

  if (!data?.configured) {
    return (
      <Panel title="Billing" subtitle="Plan and subscription">
        <p className="text-sm text-muted">Billing is not configured in this environment.</p>
      </Panel>
    );
  }

  const sub = data.subscription;
  const intervalLabel = sub?.billingInterval === "year" ? "Annual" : "Monthly";

  return (
    <Panel
      title="Billing"
      subtitle="Plan and subscription"
      action={
        <Tag tone={data.plan === "pro" ? "mint" : "neutral"}>
          {data.plan === "pro" ? "Pro" : "Free"}
        </Tag>
      }
    >
      {data.plan === "pro" && sub ? (
        <div className="space-y-4">
          <MetaRow
            items={[
              { label: "Plan", value: `Pro · ${intervalLabel}` },
              { label: "Status", value: sub.status.replaceAll("_", " ") },
              { label: "Renews", value: fmt(sub.currentPeriodEnd) },
              {
                label: "Cancellation",
                value: sub.cancelAtPeriodEnd ? "At period end" : "None scheduled",
              },
            ]}
          />
          <UsageLine usage={data.usage} />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => portal.mutate()}
              loading={portal.isPending}
            >
              Manage subscription
            </Button>
            <span className="text-[11px] text-muted">
              Invoices, payment method and cancellation are handled by Paddle.
            </span>
          </div>
          {portalError && <p className="text-xs text-ember">{portalError}</p>}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="max-w-xl text-sm leading-6 text-muted">
            Free includes one research project, 25 papers, the evidence graph, gaps, the
            literature review, teams and exports. Pro adds unlimited projects and papers, full-text PDFs, data
            analysis, full manuscripts and the research monitor.
          </p>
          <UsageLine usage={data.usage} />
          <div className="flex flex-wrap items-center gap-3">
            <UpgradeButton interval="month">Upgrade — {prices.month}/month</UpgradeButton>
            <UpgradeButton interval="year" variant="secondary">
              Annual — {prices.year}/year
            </UpgradeButton>
          </div>
          <PriceNote prices={prices} />
          <p className="text-[11px] leading-4 text-muted">
            Sandbox billing. Paddle handles tax and payment details; use a Paddle test card.
          </p>
        </div>
      )}
    </Panel>
  );
}
