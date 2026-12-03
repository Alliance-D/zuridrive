/**
 * The trip: owner accepts, both sides photograph the car, the trip starts,
 * both confirm the return, the renter reviews.
 *
 * The trip moves to ACTIVE only when the hourly activate-trips job runs. Set
 * E2E_CRON_SECRET to have this spec call it; otherwise run the workflow by
 * hand (gh workflow run scheduled-jobs.yml -f group=hourly) before the
 * "once the trip has started" steps.
 */

import { test, expect, type Page } from "@playwright/test";
import { watch } from "../support/audit";
import { loadState, authFile } from "../support/test-data";
import { uploadConditionPhotos } from "../support/ui";

const owner = { storageState: authFile("owner") };
const renter = { storageState: authFile("renter") };

function ownerBooking(page: Page) {
  return page.goto(`/en/owner/bookings/${loadState().bookingId}`);
}
function renterBooking(page: Page) {
  return page.goto(`/en/dashboard/bookings/${loadState().bookingId}`);
}

test.describe("owner", () => {
  test.use(owner);

  test("accepts the request", async ({ page }, info) => {
    expect(loadState().bookingId, "run 03-renter first").toBeTruthy();
    const record = watch(page);
    await ownerBooking(page);
    await record("owner booking request", info);
    await page.getByRole("button", { name: /accept booking/i }).click();
    await expect(page.getByRole("button", { name: /accept booking/i })).toHaveCount(0, {
      timeout: 20_000,
    });
    await record("owner booking accepted", info);
  });

  test("takes pre-trip photos", async ({ page }, info) => {
    const record = watch(page);
    await page.goto(`/en/owner/bookings/${loadState().bookingId}/photos?phase=PRE_TRIP`);
    await record("owner pre-trip photo uploader", info);
    await uploadConditionPhotos(page, "ZD TEST owner pre-trip");
    await expect(page.getByText(/submitted/i).first()).toBeVisible({ timeout: 30_000 });
    await page.waitForURL((url) => !url.pathname.endsWith("/photos"), { timeout: 30_000 });
    await record("owner after submitting pre-trip photos", info);
    // Back to the booking they came from, not the renter's dashboard.
    await expect.soft(page, "owner returns to their booking").toHaveURL(/\/owner\/bookings\/[^/]+$/);
  });
});

test.describe("renter", () => {
  test.use(renter);

  test("sees the confirmed booking and takes pre-trip photos", async ({ page }, info) => {
    const record = watch(page);
    await renterBooking(page);
    await record("renter booking confirmed", info);
    await page.goto(`/en/dashboard/bookings/${loadState().bookingId}/photos?phase=PRE_TRIP`);
    await record("renter pre-trip photo uploader", info);
    await uploadConditionPhotos(page, "ZD TEST renter pre-trip");
    await page.waitForURL(/\/dashboard\/bookings\/[^/]+$/, { timeout: 30_000 });
    await record("renter booking after pre-trip photos", info);
  });
});

test.describe("once the trip has started", () => {
  test.beforeAll(async ({ request }) => {
    // With the secret, start the trip now. Without it, these steps rely on
    // the hourly job (or a manual run of the workflow) having done so.
    const secret = process.env.E2E_CRON_SECRET;
    if (!secret) return;
    const res = await request.get("/api/cron/activate-trips", {
      headers: { authorization: `Bearer ${secret}` },
    });
    expect(res.status(), "activate-trips ran").toBe(200);
  });

  test.describe("renter", () => {
    test.use(renter);
    test("confirms the return", async ({ page }, info) => {
      const record = watch(page);
      await renterBooking(page);
      await record("renter trip active", info);
      await page.getByRole("button", { name: /i returned the car/i }).click();
      await expect(page.getByText(/waiting for/i).first()).toBeVisible({ timeout: 20_000 });
      await record("renter return confirmed", info);
    });
  });

  test.describe("owner", () => {
    test.use(owner);
    test("confirms the return, completing the trip", async ({ page }, info) => {
      const record = watch(page);
      await ownerBooking(page);
      await record("owner trip awaiting return", info);
      await page.getByRole("button", { name: /car has been returned/i }).click();
      await expect(page.getByText(/completed/i).first()).toBeVisible({ timeout: 20_000 });
      await record("owner trip completed", info);
    });
  });

  test.describe("renter", () => {
    test.use(renter);
    test("leaves a review", async ({ page }, info) => {
      const record = watch(page);
      await page.goto(`/en/dashboard/bookings/${loadState().bookingId}/review`);
      await record("renter review form", info);
      // Five stars in every category.
      const fiveStars = page.getByRole("button", { name: "5 stars" });
      await expect(fiveStars).toHaveCount(4);
      for (const star of await fiveStars.all()) await star.click();
      await page.locator("textarea").first().fill("ZD TEST review — automated check, please ignore.");
      await page.getByRole("button", { name: /post review/i }).click();
      // Posting returns the renter to the booking.
      await page.waitForURL((url) => !url.pathname.endsWith("/review"), { timeout: 20_000 });
      await record("renter review submitted", info);
    });
  });
});
