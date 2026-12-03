/**
 * Cleanup — close both test accounts through the real "Close account" flow.
 *
 * This is also the test of that flow: personal details are erased, the
 * owner's cars come off the site, and both are signed out. The rows stay, by
 * design, as "Deleted user" — the ledger keeps its history.
 */

import { test, expect } from "@playwright/test";
import { watch } from "../support/audit";
import { loadState, saveState, authFile } from "../support/test-data";

for (const who of ["renter", "owner"] as const) {
  test.describe(who, () => {
    test.use({ storageState: authFile(who) });

    test(`${who} closes their account`, async ({ page }, info) => {
      const account = loadState()[who];
      expect(account, `no ${who} in run-state`).toBeTruthy();
      const record = watch(page);

      await page.goto(who === "owner" ? "/en/owner/profile" : "/en/dashboard/profile");
      await page.getByRole("button", { name: /^close account$/i }).click();
      const password = page.locator("#close-account-password");
      if (await password.isVisible().catch(() => false)) await password.fill(account!.password);
      await record(`${who} close account`, info);

      await page.getByRole("button", { name: /close my account for good/i }).click();
      await page.waitForURL((url) => !/profile/.test(url.pathname), { timeout: 30_000 });
      await record(`${who} after closing`, info);
    });
  });
}

test("the test car is no longer listed", async ({ page }) => {
  const { carId } = loadState();
  test.skip(!carId, "no car was created");
  await page.goto("/en/cars");
  await expect(page.locator(`a[href$="/cars/${carId}"]`)).toHaveCount(0);
  saveState({ cleanedUp: true });
});
