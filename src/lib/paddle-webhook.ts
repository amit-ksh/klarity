import "server-only";
import { EventName, type EventEntity } from "@paddle/paddle-node-sdk";
import { audit } from "./audit";
import * as repo from "./repo";
import { startMonitors } from "./runtime";
import { SubscriptionSchema, type Subscription } from "./schemas";

type PaddleCustomData = Record<string, unknown> | null | undefined;

type PaddleSubscription = {
  id: string;
  status: string;
  customerId?: string;
  customer_id?: string;
  currencyCode?: string | null;
  currency_code?: string | null;
  createdAt?: string;
  created_at?: string;
  updatedAt?: string;
  updated_at?: string;
  customData?: PaddleCustomData;
  custom_data?: PaddleCustomData;
  billingCycle?: { interval?: string } | null;
  billing_cycle?: { interval?: string } | null;
  currentBillingPeriod?: { startsAt: string; endsAt: string } | null;
  current_billing_period?: { starts_at: string; ends_at: string } | null;
  scheduledChange?: { action: string; effectiveAt: string } | null;
  scheduled_change?: { action: string; effective_at: string } | null;
  managementUrls?: {
    updatePaymentMethod?: string | null;
    cancel?: string | null;
    viewSubscription?: string | null;
  } | null;
  management_urls?: {
    update_payment_method?: string | null;
    cancel?: string | null;
    view_subscription?: string | null;
  } | null;
  items?: Array<{
    price?: {
      id?: string;
      billingCycle?: { interval?: string };
      billing_cycle?: { interval?: string };
    };
    product?: { id?: string };
  }>;
};

type PaddleCustomer = {
  id: string;
  email?: string;
  customData?: PaddleCustomData;
  custom_data?: PaddleCustomData;
  createdAt?: string;
  created_at?: string;
  updatedAt?: string;
  updated_at?: string;
};

function accountIdFromCustomData(customData: PaddleCustomData) {
  if (!customData || typeof customData !== "object") return null;
  const value = (customData as Record<string, unknown>).accountId;
  return typeof value === "string" && value.length > 0 ? value : null;
}

async function resolveAccountId(
  customData: PaddleCustomData,
  customerId?: string | null,
  subscriptionId?: string | null,
) {
  return (
    accountIdFromCustomData(customData) ??
    (customerId ? await repo.getAccountByCustomer(customerId) : null) ??
    (subscriptionId ? await repo.getAccountBySubscription(subscriptionId) : null)
  );
}

function toSubscription(data: PaddleSubscription, accountId: string): Subscription {
  const item = data.items?.[0];
  const interval =
    data.billingCycle?.interval ??
    data.billing_cycle?.interval ??
    item?.price?.billingCycle?.interval ??
    item?.price?.billing_cycle?.interval;
  const scheduled = data.scheduledChange ?? data.scheduled_change ?? null;
  const scheduledAction =
    scheduled && "action" in scheduled ? scheduled.action : null;
  const scheduledAt =
    scheduled && "effectiveAt" in scheduled
      ? scheduled.effectiveAt
      : scheduled && "effective_at" in scheduled
        ? scheduled.effective_at
        : null;
  const period = data.currentBillingPeriod ?? data.current_billing_period ?? null;
  const management = data.managementUrls ?? data.management_urls ?? null;
  const at = new Date().toISOString();

  return SubscriptionSchema.parse({
    id: data.id,
    accountId,
    customerId: data.customerId ?? data.customer_id ?? null,
    status: data.status,
    priceId: item?.price?.id ?? null,
    productId: item?.product?.id ?? null,
    currencyCode: data.currencyCode ?? data.currency_code ?? null,
    billingInterval: interval === "month" || interval === "year" ? interval : null,
    currentPeriodStart:
      (period && "startsAt" in period ? period.startsAt : null) ??
      (period && "starts_at" in period ? period.starts_at : null),
    currentPeriodEnd:
      (period && "endsAt" in period ? period.endsAt : null) ??
      (period && "ends_at" in period ? period.ends_at : null),
    cancelAtPeriodEnd: scheduledAction === "cancel",
    scheduledChange: scheduledAction && scheduledAt ? `${scheduledAction}@${scheduledAt}` : null,
    managementUrl:
      (management && "updatePaymentMethod" in management ? management.updatePaymentMethod : null) ??
      (management && "update_payment_method" in management
        ? management.update_payment_method
        : null) ??
      null,
    cancelUrl:
      (management && "cancel" in management ? management.cancel : null) ?? null,
    createdAt: data.createdAt ?? data.created_at ?? at,
    updatedAt: data.updatedAt ?? data.updated_at ?? at,
  });
}

export async function processPaddleEvent(event: EventEntity) {
  switch (event.eventType) {
    case EventName.SubscriptionCreated:
    case EventName.SubscriptionUpdated:
    case EventName.SubscriptionCanceled:
    case EventName.SubscriptionActivated:
    case EventName.SubscriptionPastDue:
    case EventName.SubscriptionPaused:
    case EventName.SubscriptionResumed:
    case EventName.SubscriptionTrialing: {
      const data = event.data as unknown as PaddleSubscription;
      const accountId = await resolveAccountId(
        data.customData ?? data.custom_data,
        data.customerId ?? data.customer_id,
        data.id,
      );
      if (!accountId) {
        console.warn("[paddle] subscription event without an account mapping", data.id);
        return;
      }
      const next = toSubscription(data, accountId);
      const before = await repo.getSubscription(next.id);
      await repo.saveSubscription(next);
      if (before?.status !== next.status) {
        await audit("plan.changed", { accountId, actorId: null, detail: { status: next.status } });
      }
      // If this fails, Paddle sends the event again and only what is still missing is started.
      await startMonitors(accountId);
      return;
    }
    case EventName.CustomerCreated:
    case EventName.CustomerUpdated: {
      const data = event.data as unknown as PaddleCustomer;
      const accountId = await resolveAccountId(data.customData ?? data.custom_data, data.id);
      if (!accountId || !data.email) {
        console.warn("[paddle] customer event without an account mapping", data.id);
        return;
      }
      const at = new Date().toISOString();
      await repo.saveBillingCustomer({
        accountId,
        customerId: data.id,
        email: data.email,
        createdAt: data.createdAt ?? data.created_at ?? at,
        updatedAt: data.updatedAt ?? data.updated_at ?? at,
      });
      return;
    }
    default:
      return;
  }
}
