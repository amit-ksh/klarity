import "server-only";
import { db } from "./store";

/**
 * What an account has used, kept apart from its projects so that deleting a project
 * doesn't give anything back. One row per account, meter and period; old rows expire.
 */
export type Period = "day" | "month";

const PK = (accountId: string) => `USAGE#${accountId}`;
const DAY_MS = 86_400_000;

export const periodKey = (period: Period, at = new Date()) => at.toISOString().slice(0, period === "day" ? 10 : 7);

/** When the current period ends (UTC). */
export function periodEnd(period: Period, at = new Date()) {
  return period === "day"
    ? new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate() + 1))
    : new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1));
}

const row = (meter: string, period: Period, at?: Date) => `${meter}#${periodKey(period, at)}`;

/**
 * Use some of an allowance. Checking and counting are one step in the database, so
 * requests at the same moment, on any server, can't go over `limit` together.
 */
export async function use(accountId: string, meter: string, period: Period, limit: number, amount = 1): Promise<boolean> {
  const expiresAt = periodEnd(period).getTime() + 35 * DAY_MS;
  return (await db.bump(PK(accountId), row(meter, period), amount, { limit, expiresAt })) !== null;
}

/** Use as much of `amount` as is left, in steps of `step`. Returns how much that was. */
export async function useUpTo(accountId: string, meter: string, period: Period, limit: number, amount: number, step = 1) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const left = limit - (await used(accountId, meter, period));
    const take = Math.floor(Math.min(amount, left) / step) * step;
    if (take <= 0) return 0;
    // Someone else may use some in between. Then look again.
    if (await use(accountId, meter, period, limit, take)) return take;
  }
  return 0;
}

/** Give back an allowance that turned out not to be needed. */
export async function giveBack(accountId: string, meter: string, period: Period, amount = 1, at?: Date) {
  // Pro accounts don't use every meter; never leave a credit behind.
  if ((await db.counter(PK(accountId), row(meter, period, at))) < amount) return;
  await db.bump(PK(accountId), row(meter, period, at), -amount);
}

export const used = async (accountId: string, meter: string, period: Period) =>
  Math.max(0, await db.counter(PK(accountId), row(meter, period)));

const LOCK_MS = 20_000;

/**
 * Run `fn` while no other request of this account does the same. Returns null if one is,
 * after waiting `waitMs` for it to finish.
 */
export async function oneAtATime<T>(accountId: string, name: string, fn: () => Promise<T>, waitMs = 0): Promise<T | null> {
  const giveUp = Date.now() + waitMs;
  for (;;) {
    if (await lock(accountId, name)) break;
    if (Date.now() >= giveUp) return null;
    await new Promise((r) => setTimeout(r, 100));
  }
  try {
    return await fn();
  } finally {
    await db.del(PK(accountId), LOCK(name));
  }
}

const LOCK = (name: string) => `LOCK#${name}`;
async function lock(accountId: string, name: string): Promise<boolean> {
  const mine = { until: Date.now() + LOCK_MS };
  if (await db.create(PK(accountId), LOCK(name), mine)) return true;
  const held = await db.get<typeof mine>(PK(accountId), LOCK(name));
  if (held && held.until > Date.now()) return false;
  // A server that stopped halfway leaves its lock behind.
  await db.del(PK(accountId), LOCK(name));
  return db.create(PK(accountId), LOCK(name), mine);
}
