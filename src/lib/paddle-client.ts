"use client";

import { initializePaddle, type Paddle } from "@paddle/paddle-js";

let promise: Promise<Paddle | null> | null = null;

export function getPaddle() {
  if (typeof window === "undefined") return Promise.resolve(null);
  const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
  const environment = (process.env.NEXT_PUBLIC_PADDLE_ENV ?? "sandbox") as
    | "sandbox"
    | "production";
  if (!token) return Promise.resolve(null);

  if (!promise) {
    promise = initializePaddle({ token, environment })
      .then((paddle) => paddle ?? null)
      .catch((error) => {
        promise = null;
        throw error;
      });
  }
  return promise;
}
