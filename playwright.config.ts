import { defineConfig, devices } from "@playwright/test";

const appId = "keyway_fixture";
const database = process.env.TEST_DATABASE_URL;
if (!database) throw new Error("Run `npm run e2e`, which starts a throwaway database");

// Two copies of the app: one as deployed, and one with payments on and a pretend wallet.
const real = { web: "http://localhost:3100", api: "http://localhost:4100" };
const simulated = { web: "http://localhost:3101", api: "http://localhost:4101" };
const apiEnv = (web: string, port: string, payments: string) => ({
  DATABASE_URL: database, WEB_ORIGIN: web, KEYWAY_APP_ID: appId, LINK_SECRET: "e2e-only-".repeat(5), PORT: port, PAYMENTS: payments, INTERNAL_TOKEN: "e2e-only-".repeat(5),
});

const desktop = { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1440, height: 980 } };
const mobile = { ...devices["Pixel 7"], channel: "chrome", viewport: { width: 390, height: 844 } };

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { trace: "retain-on-failure" },
  projects: [
    { name: "desktop", testIgnore: "payments.spec.ts", use: { ...desktop, baseURL: real.web } },
    { name: "mobile", testIgnore: "payments.spec.ts", use: { ...mobile, baseURL: real.web } },
    { name: "payments", testMatch: "payments.spec.ts", fullyParallel: false, use: { ...desktop, baseURL: simulated.web } },
    { name: "payments-mobile", testMatch: "payments.spec.ts", fullyParallel: false, dependencies: ["payments"], use: { ...mobile, baseURL: simulated.web } },
  ],
  webServer: [
    { command: "node packages/db/src/migrate-cli.ts && node apps/api/src/main.ts", url: `${real.api}/health`, env: apiEnv(real.web, "4100", "off") },
    { command: "node packages/db/src/migrate-cli.ts && node apps/api/src/main.ts", url: `${simulated.api}/health`, env: apiEnv(simulated.web, "4101", "on") },
    { command: "node e2e/ledger.mjs", url: "http://localhost:4200" },
    {
      // Production builds, not the dev server.
      command: "npm run build -w @frictionless/web && npm exec -w @frictionless/web -- next start --port 3100",
      url: real.web, timeout: 180_000, env: { API_ORIGIN: real.api, NEXT_PUBLIC_KEYWAY_APP_ID: appId },
    },
    {
      command: "npm run build -w @frictionless/web && npm exec -w @frictionless/web -- next start --port 3101",
      url: simulated.web, timeout: 180_000,
      env: { API_ORIGIN: simulated.api, NEXT_PUBLIC_KEYWAY_APP_ID: appId, WALLET_MODE: "simulated", NEXT_PUBLIC_TEST_LEDGER: "http://localhost:4200" },
    },
  ],
});
