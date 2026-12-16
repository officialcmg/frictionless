import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_SERVER } from "next/constants.js";

// Both are read when the app is built, so a change needs a new deployment.
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required. See .env.example.`);
  return value;
}

export default function config(phase: string): NextConfig {
  const building = phase !== PHASE_PRODUCTION_SERVER;
  if (building) required("NEXT_PUBLIC_KEYWAY_APP_ID");
  const apiOrigin = building ? new URL(required("API_ORIGIN")).origin : "";

  // Browser tests build a separate copy with a pretend wallet. Vercel never sets this.
  const simulated = process.env.WALLET_MODE === "simulated";
  if (simulated && process.env.VERCEL) throw new Error("The simulated wallet can't be deployed.");

  return {
    ...(simulated && { distDir: ".next-simulated" }),
    poweredByHeader: false,
    transpilePackages: ["@frictionless/contracts"],
    turbopack: {
      root: fileURLToPath(new URL("../..", import.meta.url)),
      resolveAlias: { "wallet-entry": simulated ? "./test/wallet.simulated.tsx" : "./components/wallet.tsx" },
    },
    async rewrites() {
      return [{ source: "/api/:path*", destination: `${apiOrigin}/:path*` }];
    },
    async headers() {
      return [
        {
          source: "/:path*",
          headers: [
            { key: "content-security-policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
            { key: "referrer-policy", value: "strict-origin-when-cross-origin" },
            { key: "x-content-type-options", value: "nosniff" },
          ],
        },
        // Vercel can cache proxied responses on new projects. API responses are personal, so never do.
        { source: "/api/:path*", headers: [{ key: "x-vercel-enable-rewrite-caching", value: "0" }] },
      ];
    },
  };
}
