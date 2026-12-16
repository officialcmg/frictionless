import { defineConfig, devices } from "@playwright/test";

const web = "http://localhost:3100";
const api = "http://localhost:4100";
const appId = "keyway_fixture";
const database = process.env.TEST_DATABASE_URL;
if (!database) throw new Error("Run `npm run e2e`, which starts a throwaway database");

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: web, channel: "chrome", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1440, height: 980 } } },
    { name: "mobile", use: { ...devices["Pixel 7"], channel: "chrome", viewport: { width: 390, height: 844 } } },
  ],
  webServer: [
    {
      command: "node packages/db/src/migrate-cli.ts && node apps/api/src/main.ts",
      url: `${api}/health`,
      env: { DATABASE_URL: database, WEB_ORIGIN: web, KEYWAY_APP_ID: appId, LINK_SECRET: "e2e-only-".repeat(5), PORT: "4100" },
    },
    {
      // The production build, not the dev server.
      command: "npm run build -w @frictionless/web && npm exec -w @frictionless/web -- next start --port 3100",
      url: web,
      timeout: 180_000,
      env: { API_ORIGIN: api, NEXT_PUBLIC_KEYWAY_APP_ID: appId },
    },
  ],
});
