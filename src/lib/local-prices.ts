"use client";

import { useEffect, useState, type RefObject } from "react";
import { BASE_PRICES, tidyPrice } from "./pricing";
import { getPaddle } from "./paddle-client";

export type Prices = {
  month: string;
  year: string;
  /** what the Free plan costs, in the same currency */
  zero: string;
  /** For example "Indian Rupee". null while the dollar price stands in. */
  currency: string | null;
  taxIncluded: boolean;
};

const BASE: Prices = { ...BASE_PRICES, currency: null, taxIncluded: false };

// In English like the rest of the page, whatever the browser speaks.
const currencyName = (code: string) => {
  try {
    return new Intl.DisplayNames("en", { type: "currency" }).of(code) ?? code;
  } catch {
    return code;
  }
};

/**
 * What Pro costs where this visitor is, with tax. Paddle works out the place from their
 * address, exactly as it does at checkout, so both show the same amount.
 */
async function load(): Promise<Prices> {
  const res = await fetch("/api/pricing");
  if (!res.ok) throw new Error("no prices");
  const ids = (await res.json()) as { month: string; year: string };
  const paddle = await getPaddle();
  if (!paddle) throw new Error("no Paddle");
  const { data } = await paddle.PricePreview({
    items: [ids.month, ids.year].map((priceId) => ({ priceId, quantity: 1 })),
  });
  const line = (id: string) => {
    const found = data.details.lineItems.find((l) => l.price.id === id);
    if (!found) throw new Error("price missing");
    return found;
  };
  const [month, year] = [line(ids.month), line(ids.year)];
  return {
    month: tidyPrice(month.formattedTotals.total),
    year: tidyPrice(year.formattedTotals.total),
    zero: new Intl.NumberFormat("en", { style: "currency", currency: data.currencyCode, maximumFractionDigits: 0 }).format(0),
    currency: currencyName(data.currencyCode),
    taxIncluded: Number(month.totals.tax) > 0,
  };
}

let shared: Promise<Prices> | null = null;

/**
 * Prices for this visitor. Starts with the dollar prices, and keeps them if Paddle can't be
 * reached. With `near`, nothing is downloaded until that element is close to the screen.
 */
export function usePrices(near?: RefObject<Element | null>): Prices {
  const [prices, setPrices] = useState(BASE);
  useEffect(() => {
    let active = true;
    const start = () => {
      shared ??= load().catch((e: Error) => {
        shared = null; // try again next time
        throw e;
      });
      shared.then((p) => active && setPrices(p)).catch(() => undefined);
    };
    const element = near?.current;
    if (!element) {
      start();
      return () => {
        active = false;
      };
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        start();
      },
      { rootMargin: "900px" },
    );
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [near]);
  return prices;
}
