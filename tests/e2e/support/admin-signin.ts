/**
 * Let a person sign in as an admin by hand, and keep the session for the
 * admin steps of a run.
 *
 *   E2E_BASE_URL=https://… npx tsx tests/e2e/support/admin-signin.ts
 *
 * Opens a visible browser on the login page and waits — up to ten minutes —
 * for the person to reach /admin. Their password never passes through the
 * test code; only the resulting session is saved, to <output>/auth-admin.json.
 * That file is a live admin session: delete it when the run is over (the
 * cleanup spec does).
 */

import { chromium } from "@playwright/test";
import { authFile } from "./test-data";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

async function main() {
  const browser = await chromium.launch({ channel: "msedge", headless: false });
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  // No callbackUrl: an admin lands on /admin by role anyway.
  await page.goto("/en/login");

  console.log("Sign in as an admin in the browser window. Waiting…");
  // Path only, so a query string mentioning /admin cannot match.
  await page.waitForURL((url) => /^\/[a-z]{2}\/admin(\/|$)/.test(url.pathname), {
    timeout: 10 * 60 * 1000,
  });
  await context.storageState({ path: authFile("admin") });
  console.log("Signed in. Session saved for the admin steps.");
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
