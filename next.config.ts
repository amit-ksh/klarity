import type { NextConfig } from "next";

const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
const posthogOrigin = (() => {
  try {
    return new URL(posthogHost).origin;
  } catch {
    return "https://us.i.posthog.com";
  }
})();

// Amplify Auth (the Gen 3 backend) lives on its own host; the browser calls it directly.
const backendOrigin = (() => {
  try {
    return new URL(process.env.AMPLIFY_BACKEND_URL ?? "").origin;
  } catch {
    return "";
  }
})();

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV !== "production" ? " 'unsafe-eval'" : ""} https://*.posthog.com https://*.i.posthog.com https://challenges.cloudflare.com https://cdn.paddle.com https://*.paddle.com`,
  "style-src 'self' 'unsafe-inline' https://*.paddle.com",
  "img-src 'self' data: blob: https://*.posthog.com https://*.i.posthog.com https://*.paddle.com https://*.paddleusercontent.com",
  "font-src 'self' data: https://*.paddle.com",
  `connect-src 'self' ${posthogOrigin} https://*.i.posthog.com https://*.posthog.com${backendOrigin ? ` ${backendOrigin}` : ""} https://*.paddle.com https://*.paddleusercontent.com https://pay.paddle.io`,
  "frame-src 'self' https://challenges.cloudflare.com https://*.paddle.com https://pay.paddle.io",
  "worker-src 'self' blob:",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(process.env.NODE_ENV === "production" ? ["upgrade-insecure-requests"] : []),
].join("; ");

/**
 * API responses are data and are never meant to be opened as a page. Uploaded SVGs are
 * among them and may contain scripts, so nothing in here may run or reach Klarity's origin.
 * The headers below replace those a route sets itself, which is why this lives here.
 */
const apiCsp = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Content-Security-Policy", value: csp },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: { position: "bottom-right" },
  // Next 16's image optimizer pulls in optional wasm32 packages that npm cannot
  // install on x64. Keep it out of the server bundle; the app does not use next/image.
  serverExternalPackages: ["@next/safe-image-optimization", "unpdf"],
  images: { unoptimized: true },
  // Amplify injects these for an app with a backend. The browser client needs
  // them inlined; both are safe to ship (the key only grants `anon`).
  env: {
    AMPLIFY_BACKEND_URL: process.env.AMPLIFY_BACKEND_URL ?? "",
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? "",
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // The last match wins for a header that is set twice.
      // Files that keep their name when they change: a day in the browser, then a check.
      ...["/mascot/(.*)", "/demo/(.*)"].map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      })),
      { source: "/api/(.*)", headers: [{ key: "Content-Security-Policy", value: apiCsp }] },
    ];
  },
};

export default nextConfig;
