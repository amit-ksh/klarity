"use client";

import Link from "next/link";
import { useRef } from "react";
import { PriceNote } from "@/components/billing/PriceNote";
import { UpgradeButton } from "@/components/billing/UpgradeButton";
import { buttonStyles } from "@/components/ui";
import { usePrices } from "@/lib/local-prices";
import { PRICING_TIERS } from "@/lib/pricing";

/** The plans, priced for wherever the visitor is. */
export function Plans() {
  const section = useRef<HTMLDivElement>(null);
  const prices = usePrices(section);
  return (
    <div ref={section} className="mt-10 grid gap-4 md:grid-cols-3">
      {PRICING_TIERS.map((tier) => (
        <div
          key={tier.name}
          className={
            tier.highlighted
              ? "flex h-full flex-col gap-5 border border-ink bg-ink p-7 text-fg"
              : "flex h-full flex-col gap-5 border border-ink/15 bg-white p-7 text-ink"
          }
        >
          <div>
            <p className={`label ${tier.highlighted ? "text-fg/70" : "text-ink/65"}`}>
              {tier.name}
            </p>
            <p className="mt-3 flex items-baseline gap-1 text-4xl font-medium tracking-[-0.03em]">
              {tier.name === "Free" ? prices.zero : tier.name === "Pro" ? prices.month : tier.price}
              {tier.cadence && (
                <span className={`text-sm font-normal ${tier.highlighted ? "text-muted" : "text-ink/65"}`}>
                  {tier.cadence}
                </span>
              )}
            </p>
            <p className={`mt-1 text-sm ${tier.highlighted ? "text-muted" : "text-ink/60"}`}>
              {tier.description}
            </p>
          </div>
          <ul className={`grid gap-2.5 text-sm leading-5 ${tier.highlighted ? "text-muted" : "text-ink/70"}`}>
            {tier.features.map((feature) => (
              <li key={feature} className="flex gap-2">
                <span aria-hidden className="text-pink">
                  —
                </span>
                {feature}
              </li>
            ))}
          </ul>
          {tier.name === "Pro" ? (
            <div className="mt-auto grid gap-2">
              <UpgradeButton interval="month">Go Pro — {prices.month}/month</UpgradeButton>
              <UpgradeButton interval="year" variant="ghost">
                Annual — {prices.year}/year
              </UpgradeButton>
              <PriceNote prices={prices} />
            </div>
          ) : (
            <Link
              href={tier.href}
              className={buttonStyles({
                variant: tier.highlighted ? "primary" : "secondary",
                className: `mt-auto ${tier.highlighted ? "" : "border border-ink/15"}`,
              })}
            >
              {tier.cta}
            </Link>
          )}
        </div>
      ))}
    </div>
  );
}
