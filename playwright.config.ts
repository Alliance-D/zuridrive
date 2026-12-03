/**
 * Playwright configuration — end-to-end tests in tests/e2e/.
 *
 * These drive a real browser through the site the way people use it: an owner
 * listing a car, a renter booking it, both seeing the trip through. They are
 * separate from Vitest (tests/**\/*.test.ts) and named *.spec.ts so neither
 * runner picks up the other's files.
 *
 *   npm run e2e                       # against http://localhost:3000
 *   E2E_BASE_URL=https://… npm run e2e # against a deployment
 *
 * Against a deployment the journeys create real rows: every name they write
 * starts with "ZD TEST" so it can be found and cleaned up (see
 * tests/e2e/support/test-data.ts).
 *
 * Uses the installed Microsoft Edge rather than a downloaded browser, and
 * writes everything it produces under E2E_OUTPUT_DIR (default .e2e-output/).
 */

import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const outputRoot = process.env.E2E_OUTPUT_DIR ?? ".e2e-output";

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  outputDir: `${outputRoot}/results`,
  // Journeys depend on what earlier steps created, and a deployment should not
  // be hit by several browsers at once.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: `${outputRoot}/report`, open: "never" }],
    ["json", { outputFile: `${outputRoot}/results.json` }],
  ],
  use: {
    baseURL,
    channel: "msedge",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    navigationTimeout: 60_000,
    actionTimeout: 15_000,
  },
  projects: [
    // Page audits run at both sizes.
    {
      name: "desktop",
      testIgnore: "journeys/**",
      use: { viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile",
      testIgnore: "journeys/**",
      // A mid-range Android phone — the device most renters here will use.
      use: { ...devices["Pixel 7"], channel: "msedge" },
    },
    // Journeys create data, so they run once, in file order (01-owner, 02-renter…).
    {
      name: "journeys",
      testMatch: "journeys/**/*.spec.ts",
      // Uploads and several audited pages per step take longer than a page check.
      timeout: 300_000,
      use: { viewport: { width: 1440, height: 900 } },
    },
  ],
});
