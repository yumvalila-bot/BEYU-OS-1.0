import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      {
        // X10THINK P2 — offline shell boundary. No governed API response may
        // ever be written to a client cache (browser HTTP cache, service
        // worker Cache Storage, or an intermediary): tenant data stays out of
        // every offline store except the explicit encrypted provisional store.
        source: "/api/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate" },
          { key: "Pragma", value: "no-cache" },
        ],
      },
      {
        // The service worker itself must never be served stale: a revoked or
        // corrected shell policy has to reach devices on the next check.
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, must-revalidate" }],
      },
    ];
  },
  // Health OS: no proxy to the standalone sector backend. The Health SPA's
  // sign-in calls /health-os/auth/* and now fails closed, because the backend
  // refuses standalone credentials (audit C-2, decision D-3). Identity is BEYU's.
  // Do not add a rewrite here until the governed identity bridge is implemented
  // and verified. Whether the sector backend is deployed at all is decision D-4.
};

export default nextConfig;
