import { defineConfig } from "@playwright/test";

/**
 * E2E tests assume the full stack is running locally:
 *   1. PostgreSQL   pnpm db:start
 *   2. API          pnpm --filter @cafe/api dev   (port 3001)
 *   3. Web          pnpm --filter @cafe/web dev   (port 5173)
 * Credentials come from env with dev defaults:
 *   E2E_USERNAME (default "admin"), E2E_PASSWORD (default "admin-dev-2026")
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  retries: 1,
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://localhost:5173",
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
