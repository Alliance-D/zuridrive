/**
 * Renter journey: sign up, find the owner's car, book it.
 *
 * Depends on 01-owner having listed a car and on it being approved (02, or an
 * admin by hand). The trip starts today so the hourly job can start it as soon
 * as both sides have taken their pre-trip photos.
 */

import { test, expect } from "@playwright/test";
import { watch } from "../support/audit";
import { newAccount, saveState, loadState, authFile } from "../support/test-data";

const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

test("renter signs up", async ({ page }, info) => {
  const record = watch(page);
  const renter = newAccount("Renter");
  saveState({ renter });

  await page.goto("/en/signup");
  await page.getByLabel(/full name/i).fill(renter.name);
  await page.getByLabel(/phone number/i).fill(renter.phone);
  await page.locator("#password").fill(renter.password);
  await page.locator("#confirm").fill(renter.password);
  const create = page.getByRole("button", { name: /create account/i });
  await expect(create, "cannot submit before agreeing").toBeDisabled();
  await page.getByRole("checkbox").last().check();
  await record("renter signup form", info);

  await create.click();
  await page.waitForURL(/\/dashboard/, { timeout: 60_000 });
  await record("renter dashboard (new account)", info);
  await page.context().storageState({ path: authFile("renter") });
});

test.describe("as the new renter", () => {
  test.use({ storageState: authFile("renter") });

  test("finds the car and books it", async ({ page }, info) => {
    const { carId } = loadState();
    expect(carId, "run 01-owner first").toBeTruthy();
    const record = watch(page);

    await page.goto("/en/cars");
    await expect(page.locator(`a[href$="/cars/${carId}"]`).first(), "listed in search").toBeVisible();
    await record("search results with the test car", info);

    await page.goto(`/en/cars/${carId}`);
    await record("test car detail", info);
    await page.getByRole("link", { name: /book this car/i }).or(
      page.getByRole("button", { name: /book this car/i }),
    ).first().click();
    await page.waitForURL(/\/book\//);

    // Step 1 — dates and pickup
    await record("booking step 1", info);
    const today = new Date();
    const end = new Date(today);
    end.setDate(end.getDate() + 3);
    const dates = page.locator('input[type="date"]');
    await dates.nth(0).fill(isoDate(today));
    await dates.nth(1).fill(isoDate(end));
    // A listed pickup point if the deployment has any, otherwise a description.
    const listed = page.locator("button:has(svg.lucide-map-pin)");
    if ((await listed.count()) > 0) {
      await listed.first().click();
    } else {
      await page
        .getByRole("textbox", { name: /e\.g\./i })
        .fill("ZD TEST pickup — outside the Kigali Convention Centre main gate");
    }
    await record("booking step 1 filled", info);
    await page.getByRole("button", { name: /^continue/i }).click();

    // Step 2 — the renter's details are pre-filled; two confirmations
    await record("booking step 2", info);
    await page.getByRole("checkbox").nth(0).check();
    await page.getByRole("checkbox").nth(1).check();
    await page.getByRole("button", { name: /^continue/i }).click();

    // Step 3 — payment
    await record("booking step 3 payment", info);
    await page.getByRole("button", { name: /send request|confirm and pay|confirm & pay/i }).click();
    // Either the renter is taken on, or the page reports a problem.
    await Promise.race([
      page.waitForURL(/confirmation|payment\?|dashboard\/bookings/, { timeout: 60_000 }),
      page.getByRole("alert").first().waitFor({ timeout: 60_000 }),
    ]).catch(() => {});
    await record("booking submitted", info);
    await expect
      .soft(page, "renter is taken past checkout once the request is sent")
      .toHaveURL(/confirmation|payment\?|dashboard\/bookings/);
  });

  test("sees the booking in their dashboard", async ({ page }, info) => {
    const record = watch(page);
    await page.goto("/en/dashboard/bookings");
    await record("renter bookings list", info);

    // Taken from the dashboard rather than the confirmation screen, so the
    // rest of the journey runs even if checkout misbehaved.
    const link = page.locator('a[href*="/dashboard/bookings/"]').first();
    await expect(link, "the booking is in the renter's list").toBeVisible();
    await link.click();
    await page.waitForURL(/\/dashboard\/bookings\/[^/]+$/);
    const reference = (await page.locator("body").innerText()).match(/ZD-\d{8}-[A-Z0-9]{4}/)?.[0];
    saveState({ bookingId: page.url().split("/").pop(), bookingReference: reference });
    await record("renter booking detail (awaiting owner)", info);
  });
});
