/** Only follow redirects within the app; "//host" and "/\host" would leave it. */
export const safeRedirect = (value: string | null) =>
  value && /^\/(?![/\\])/.test(value) ? value : "/projects";

/** Carry the destination between sign-in and sign-up, so an invite survives creating an account. */
export const withRedirect = (path: string, redirect: string | null) =>
  redirect ? `${path}?redirect_url=${encodeURIComponent(redirect)}` : path;
