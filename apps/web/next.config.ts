import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  output: "standalone",
  transpilePackages: ["@marcternos/shared"],
  // Admin panel is auth/session heavy; Cache Components fights the API proxy.
  cacheComponents: false,
  // Local dev is often opened as 127.0.0.1 or a LAN IP. Next blocks those
  // origins by default, so the page never hydrates and stays on the loader.
  allowedDevOrigins: [
    "127.0.0.1",
    "192.168.1.200",
    "100.97.64.8",
    "10.5.0.2",
    "10.100.0.2",
    "172.28.240.1",
    "192.168.137.1"
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css"
      }
    }
  }
}

export default nextConfig
