/**
 * Admin approves the test listing.
 *
 * Signs in one of two ways:
 *   • a session saved by tests/e2e/support/admin-signin.ts, where a person
 *     signed in by hand (the way to run this against production), or
 *   • E2E_ADMIN_PHONE / E2E_ADMIN_PASSWORD in the shell — never in a file.
 * With neither, this is skipped and an admin approves the listing by hand.
 */

import { test, expect } from "@playwright/test";
import { watch } from "../support/audit";
import { existsSync } from "node:fs";
import { loadState, authFile } from "../support/test-data";
import { signIn } from "../support/ui";

const phone = process.env.E2E_ADMIN_PHONE;
const password = process.env.E2E_ADMIN_PASSWORD;

const savedSession = existsSync(authFile("admin"));

test.skip(!savedSession && (!phone || !password), "no admin session or credentials");
if (savedSession) test.use({ storageState: authFile("admin") });

test("admin approves the listing", async ({ page }, info) => {
  const { carId } = loadState();
  expect(carId, "run 01-owner first").toBeTruthy();
  const record = watch(page);

  if (!savedSession) await signIn(page, phone!, password!);
  await page.goto(`/en/admin/fleet/${carId}`);
  await record("admin listing review", info);

  // Approved from the moderation queue. The detail page's buttons are not
  // used here: they post to an endpoint that does not exist (reported).
  await page.goto("/en/admin/fleet?status=PENDING_APPROVAL");
  await record("admin fleet queue", info);
  // This run's car exactly — earlier runs may have left others in the queue.
  const row = page.locator(`li:has(a[href$="/cars/${carId}"])`);
  await row.getByRole("button", { name: /^approve$/i }).click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: /approve|confirm/i });
  if (await confirm.isVisible({ timeout: 3_000 }).catch(() => false)) await confirm.click();
  await expect(row).toHaveCount(0, { timeout: 20_000 });
  await record("admin fleet queue after approving", info);

  // The owner's own pickup point is moderated separately.
  await page.goto("/en/admin/locations");
  await record("admin locations", info);
  const pickup = page.locator("li, tr").filter({ hasText: "ZD TEST pickup" }).first();
  if ((await pickup.count()) > 0) {
    await pickup.getByRole("button", { name: /^approve$/i }).click();
    await page.waitForLoadState("networkidle");
    await record("admin locations after approving", info);
  }

  const res = await page.goto(`/en/cars/${carId}`);
  expect(res?.status(), "listing is public once approved").toBe(200);
});
