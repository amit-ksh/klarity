import "server-only";
import { Environment, LogLevel, Paddle } from "@paddle/paddle-node-sdk";

let instance: Paddle | null = null;

export function paddleServer() {
  if (!process.env.PADDLE_API_KEY) {
    throw new Error("PADDLE_API_KEY is not configured");
  }
  if (!instance) {
    const environment =
      process.env.PADDLE_ENV === "production" ? Environment.production : Environment.sandbox;
    instance = new Paddle(process.env.PADDLE_API_KEY, {
      environment,
      logLevel: LogLevel.error,
    });
  }
  return instance;
}

export function proPriceId(interval: "month" | "year") {
  return interval === "year"
    ? process.env.PADDLE_PRO_ANNUAL_PRICE_ID
    : process.env.PADDLE_PRO_MONTHLY_PRICE_ID;
}
