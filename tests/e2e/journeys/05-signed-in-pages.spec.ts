/**
 * Every signed-in page, for each role, audited the same way as the public
 * pages: it loads, nothing errors, and accessibility findings are recorded.
 *
 * Read-only. Uses the sessions the journeys saved, so it runs after them and
 * before cleanup closes the accounts. The admin pages need a saved admin
 * session (tests/e2e/support/admin-signin.ts) and are skipped without one.
 */

import { test, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import { watch } from "../support/audit";
import { authFile, loadState } from "../support/test-data";

const PAGES = {
  renter: [
    "/dashboard",
    "/dashboard/bookings",
    "/dashboard/notifications",
    "/dashboard/profile",
  ],
  owner: [
    "/owner/dashboard",
    "/owner/onboarding",
    "/owner/fleet",
    "/owner/bookings",
    "/owner/earnings",
    "/owner/payouts",
    "/owner/subscription",
    "/owner/analytics",
    "/owner/locations",
    "/owner/reviews",
    "/owner/support",
    "/owner/notifications",
    "/owner/profile",
  ],
  admin: [
    "/admin",
    "/admin/analytics",
    "/admin/bookings",
    "/admin/disputes",
    "/admin/finance",
    "/admin/finance/payments",
    "/admin/finance/payouts",
    "/admin/finance/deposits",
    "/admin/finance/commissions",
    "/admin/finance/subscriptions",
    "/admin/finance/extra-charges",
    "/admin/finance/reports",
    "/admin/fleet",
    "/admin/users",
    "/admin/reviews",
    "/admin/locations",
    "/admin/neighborhoods",
    "/admin/plans",
    "/admin/support",
    "/admin/notifications",
    "/admin/team",
    "/admin/settings",
  ],
} as const;

for (const [role, paths] of Object.entries(PAGES) as [keyof typeof PAGES, readonly string[]][]) {
  test.describe(role, () => {
    test.skip(!existsSync(authFile(role)), `no saved ${role} session`);
    test.use({ storageState: authFile(role) });

    for (const path of paths) {
      test(path, async ({ page }, info) => {
        const record = watch(page);
        const res = await page.goto(`/en${path}`);
        expect(res?.status(), "page status").toBeLessThan(400);
        await expect(page, "still signed in").not.toHaveURL(/\/login/);
        const f = await record(`${role} ${path}`, info);
        expect.soft(f.consoleErrors, "console errors").toEqual([]);
        expect.soft(f.failedRequests, "failed requests").toEqual([]);
      });
    }
  });
}

test.describe("admin detail pages for the test data", () => {
  test.skip(!existsSync(authFile("admin")), "no saved admin session");
  test.use({ storageState: authFile("admin") });

  test("listing, booking and users", async ({ page }, info) => {
    const { carId, bookingId } = loadState();
    const record = watch(page);
    if (carId) {
      await page.goto(`/en/admin/fleet/${carId}`);
      await record("admin listing detail", info);
    }
    if (bookingId) {
      await page.goto(`/en/admin/bookings/${bookingId}`);
      await record("admin booking detail", info);
    }
  });
});
