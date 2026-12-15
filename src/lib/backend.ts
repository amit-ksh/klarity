import { createClient } from "@aws-amplifygen3/backend-client-js";

export type BackendClient = ReturnType<typeof createClient>;

export function backendConfig(): { url: string; key: string } | null {
  const url = process.env.AMPLIFY_BACKEND_URL;
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return { url, key };
}

let client: BackendClient | undefined;

/**
 * Browser-side Amplify backend client. The session is kept in a cookie so the
 * Next.js server (`createServerAuth`) can read the signed-in user too.
 */
export function backend(): BackendClient | null {
  if (client) return client;
  const config = backendConfig();
  if (!config) return null;
  client = createClient(config.url, config.key, {
    auth: { sessionStore: "cookie" },
  });
  return client;
}
