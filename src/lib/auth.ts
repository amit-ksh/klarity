import "server-only";
import { cookies } from "next/headers";
import { createServerAuth } from "@aws-amplifygen3/auth-js/server";

/**
 * E2E-only bypass. Requires both the bypass flag and fixtures so it can never
 * silently disable auth in a real deployment.
 */
export const authBypass = () =>
  process.env.KLARITY_AUTH_DISABLED === "1" && process.env.KLARITY_FIXTURES === "1";

export const authConfigured = () =>
  Boolean(process.env.AMPLIFY_BACKEND_URL && process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY);

export type AuthUser = { id: string; email?: string; name?: string; emailVerified?: boolean };

/** The signed-in Amplify Auth user for the incoming request, if any. */
export async function currentUser(): Promise<AuthUser | null> {
  if (authBypass()) {
    // KLARITY_DEMO_USER_ID gives local recordings a clean project list without touching other data.
    return { id: process.env.KLARITY_DEMO_USER_ID || "demo-user", email: process.env.KLARITY_DEMO_USER_EMAIL || "demo@klarity.local", emailVerified: process.env.KLARITY_DEMO_USER_EMAIL !== undefined, name: process.env.KLARITY_DEMO_USER_NAME || "Klarity Demo" };
  }

  const baseUrl = process.env.AMPLIFY_BACKEND_URL;
  const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!baseUrl || !publishableKey) return null;

  try {
    const auth = createServerAuth({
      baseUrl: `${baseUrl}/auth`,
      publishableKey,
      cookies: await cookies(),
    });
    const { data, error } = await auth.getUser();
    if (error || !data.user) return null;
    return { id: data.user.id, email: data.user.email, name: data.user.name, emailVerified: data.user.emailVerified === true };
  } catch {
    return null;
  }
}

export async function currentUserId(): Promise<string | null> {
  return (await currentUser())?.id ?? null;
}
