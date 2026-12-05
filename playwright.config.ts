import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against a running app connected to a disposable
 * Supabase project seeded with tests/e2e/README instructions. They are skipped
 * unless E2E_BASE_URL and the test account variables are set.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "iphone", use: { ...devices["iPhone 15"] } },
  ],
});
