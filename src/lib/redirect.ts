const HERE = "https://app.invalid";

/**
 * Only follow redirects within the app. Browsers read "//host", "/\\host" and even
 * "/<tab>/host" as another site, so ask the URL parser where a value really leads.
 */
export function safeRedirect(value: string | null) {
  if (value?.startsWith("/")) {
    try {
      const url = new URL(value, HERE);
      const path = url.pathname + url.search + url.hash;
      // The path itself can come out as "//host", for example from "/.//host".
      if (url.origin === HERE && new URL(path, HERE).origin === HERE) return path;
    } catch {
      /* not a URL */
    }
  }
  return "/projects";
}

/** Carry the destination between sign-in and sign-up, so an invite survives creating an account. */
export const withRedirect = (path: string, redirect: string | null) =>
  redirect ? `${path}?redirect_url=${encodeURIComponent(redirect)}` : path;
