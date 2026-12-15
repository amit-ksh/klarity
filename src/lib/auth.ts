import "server-only";
import { auth } from "@clerk/nextjs/server";

/**
 * E2E-only bypass. Requires both the bypass flag and fixtures so it can never
 * silently disable auth in a real deployment.
 */
export const authBypass = () =>
  process.env.KLARITY_AUTH_DISABLED === "1" && process.env.KLARITY_FIXTURES === "1";

export async function currentUserId(): Promise<string | null> {
  if (authBypass()) return "demo-user";
  const { userId } = await auth();
  return userId;
}
