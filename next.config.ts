import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Next 16's image optimizer pulls in optional wasm32 packages that npm cannot
  // install on x64. Keep it out of the server bundle; the app does not use next/image.
  serverExternalPackages: ["@next/safe-image-optimization"],
  images: { unoptimized: true },
};

export default nextConfig;
