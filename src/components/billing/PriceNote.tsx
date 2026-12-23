import type { Prices } from "@/lib/local-prices";

/** Says which currency this is and whether tax is in it. Room is kept for it, so nothing jumps. */
export function PriceNote({ prices, className }: { prices: Prices; className?: string }) {
  return (
    <p className={`min-h-4 text-xs leading-4 ${className ?? "text-muted"}`} aria-live="polite">
      {prices.currency && `Currency: ${prices.currency}${prices.taxIncluded ? ", tax included" : ""}.`}
    </p>
  );
}
