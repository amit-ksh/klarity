import "server-only";
import { authBypass } from "./auth";
import * as repo from "./repo";
import type { Plan, Subscription } from "./schemas";

export type BillingLimits = {
  maxProjects: number | null;
  maxPapers: number | null;
  fullText: boolean;
  data: boolean;
  paper: boolean;
  monitor: boolean;
};

export type Entitlement = {
  plan: Plan;
  subscription: Subscription | null;
  limits: BillingLimits;
};

export const FREE_LIMITS: BillingLimits = {
  maxProjects: 1,
  maxPapers: 25,
  fullText: false,
  data: false,
  paper: false,
  monitor: false,
};

export const PRO_LIMITS: BillingLimits = {
  maxProjects: null,
  maxPapers: null,
  fullText: true,
  data: true,
  paper: true,
  monitor: true,
};

/**
 * Whether a subscription is for Klarity Pro. The Paddle account can sell other things, and
 * anyone can open a checkout for any of its prices. Rows without ids predate this check.
 */
function isForPro(s: { productId: string | null; priceId: string | null }) {
  const product = process.env.PADDLE_PRO_PRODUCT_ID;
  const prices = [process.env.PADDLE_PRO_MONTHLY_PRICE_ID, process.env.PADDLE_PRO_ANNUAL_PRICE_ID].filter(Boolean);
  if (!product && !prices.length) return true;
  if (!s.productId && !s.priceId) return true;
  return (Boolean(s.productId) && s.productId === product) || (Boolean(s.priceId) && prices.includes(s.priceId!));
}

const PRO_STATUSES = new Set(["active", "trialing", "past_due"]);

export async function getEntitlement(accountId: string): Promise<Entitlement> {
  // E2E runs with fixtures and no real subscription; treat it as Pro unless the
  // billing suite explicitly asks for real entitlement state.
  if (authBypass() && process.env.KLARITY_BILLING_TEST !== "1") {
    return { plan: "pro", subscription: null, limits: PRO_LIMITS };
  }

  const subscriptions = await repo.listSubscriptions(accountId);
  const now = Date.now();
  const active =
    subscriptions
      .filter((s) => PRO_STATUSES.has(s.status) && isForPro(s))
      .filter((s) => !s.currentPeriodEnd || new Date(s.currentPeriodEnd).getTime() > now)
      .sort((a, b) => (b.currentPeriodEnd ?? "").localeCompare(a.currentPeriodEnd ?? ""))[0] ?? null;

  return active
    ? { plan: "pro", subscription: active, limits: PRO_LIMITS }
    : { plan: "free", subscription: null, limits: FREE_LIMITS };
}

export async function isPro(accountId: string) {
  return (await getEntitlement(accountId)).plan === "pro";
}
