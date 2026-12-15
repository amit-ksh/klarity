import type { NextConfig } from "next";

const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
const posthogOrigin = (() => {
  try {
    return new URL(posthogHost).origin;
  } catch {
    return "https://us.i.posthog.com";
  }
})();

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV !== "production" ? " 'unsafe-eval'" : ""} https://*.posthog.com https://*.i.posthog.com https://*.clerk.accounts.dev https://*.accounts.dev https://*.clerk.com https://challenges.cloudflare.com https://cdn.paddle.com https://*.paddle.com`,
  "style-src 'self' 'unsafe-inline' https://*.paddle.com",
  "img-src 'self' data: blob: https://*.posthog.com https://*.i.posthog.com https://img.clerk.com https://*.clerk.accounts.dev https://*.accounts.dev https://*.clerk.com https://*.paddle.com https://*.paddleusercontent.com",
  "font-src 'self' data: https://*.paddle.com",
  `connect-src 'self' ${posthogOrigin} https://*.i.posthog.com https://*.posthog.com https://*.clerk.accounts.dev https://*.accounts.dev https://*.clerk.com https://clerk-telemetry.com https://*.client.protect.clerk.com:* https://*.protect.clerk.com:* https://*.paddle.com https://*.paddleusercontent.com https://pay.paddle.io`,
  "frame-src 'self' https://challenges.cloudflare.com https://*.clerk.accounts.dev https://*.accounts.dev https://*.clerk.com https://*.protect.clerk.com https://*.paddle.com https://pay.paddle.io",
  "worker-src 'self' blob:",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(process.env.NODE_ENV === "production" ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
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
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
