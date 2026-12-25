import "server-only";
import { NextResponse } from "next/server";
import { getEntitlement } from "./billing";
import type { Plan } from "./schemas";
import { periodEnd, use, used, useUpTo } from "./usage";

/**
 * A daily allowance for everything that calls the AI model, kept in the database so it
 * holds on every server and whatever address a request comes from. Work on a project is
 * charged to its owner, whose plan pays for it. Questions are charged to whoever asks,
 * because viewers may ask too. Starting a project is limited in limits.ts instead.
 */
export const AI_COST = {
  ask: 1,
  figure: 1,
  note: 1,
  paper: 1,
  monitor: 2,
  review: 10,
  manuscript: 10,
} as const;

const METER = "ai";
const number = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value && Number.isFinite(n) && n >= 0 ? n : fallback;
};
/** 0 in the environment means no limit. */
const limitFor = (plan: Plan) =>
  (plan === "pro"
    ? number(process.env.AI_DAILY_ALLOWANCE_PRO, 600)
    : number(process.env.AI_DAILY_ALLOWANCE_FREE, 60)) || Number.MAX_SAFE_INTEGER;

const allowance = async (accountId: string) => limitFor((await getEntitlement(accountId)).plan);

/** Spend part of today's allowance. Returns the response to send when there isn't enough left. */
export async function spendAi(accountId: string, action: keyof typeof AI_COST, count = 1): Promise<NextResponse | null> {
  if (await use(accountId, METER, "day", await allowance(accountId), AI_COST[action] * count)) return null;
  const retryAfter = Math.ceil((periodEnd("day").getTime() - Date.now()) / 1000);
  return NextResponse.json(
    { error: "Today's AI allowance is used up. It starts again at midnight UTC.", code: "ai_limit" },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}

/** Spend for as many of `count` as today's allowance still covers, and say how many that is. */
export const spendAiUpTo = async (accountId: string, action: keyof typeof AI_COST, count: number) =>
  Math.floor((await useUpTo(accountId, METER, "day", await allowance(accountId), count * AI_COST[action], AI_COST[action])) / AI_COST[action]);

export async function aiUsage(accountId: string, plan: Plan) {
  const limit = limitFor(plan);
  return { used: await used(accountId, METER, "day"), limit: limit === Number.MAX_SAFE_INTEGER ? null : limit };
}
