/**
 * Owner journey: sign up, complete onboarding, list a car.
 *
 * Steps run in file order on one worker. Signup saves the signed-in session,
 * and every later step starts from it, so one step failing does not log the
 * rest out. What the journey creates is recorded in run-state.json for the
 * renter journey and for cleanup.
 *
 * Not "serial" mode on purpose: a failed check in one step (say, the plan)
 * must not hide what happens in the next.
 */

import { test, expect } from "@playwright/test";
import { watch } from "../support/audit";
import { newAccount, saveState, loadState, authFile, TEST_PREFIX } from "../support/test-data";
import { field, makeTestPhoto } from "../support/ui";

const next = /^(next|continue)/i;

test("signup requires agreeing to the terms", async ({ page }, info) => {
  const record = watch(page);
  const owner = newAccount("Owner");
  saveState({ owner });

  await page.goto("/en/signup/owner");
  await page.getByLabel(/full name/i).fill(owner.name);
  await page.getByLabel(/phone number/i).fill(owner.phone);
  await page.locator("#password").fill(owner.password);
  await page.locator("#confirm").fill(owner.password);

  const create = page.getByRole("button", { name: /create account|list my car|get started/i }).first();
  await expect(create, "cannot submit before agreeing").toBeDisabled();
  await page.getByRole("checkbox").last().check();
  await expect(create).toBeEnabled();
  await record("owner signup form", info);

  await create.click();
  await page.waitForURL(/\/owner\/onboarding/, { timeout: 60_000 });
  await record("owner onboarding (new account)", info);
  await page.context().storageState({ path: authFile("owner") });
});

test.describe("as the new owner", () => {
  test.use({ storageState: authFile("owner") });

  test("profile and payout details", async ({ page }, info) => {
    const record = watch(page);
    await page.goto("/en/owner/profile");
    await record("owner profile (empty)", info);

    await field(page, /mobile money|momo/i).fill(loadState().owner!.phone);
    await page.getByRole("button", { name: /^save/i }).first().click();
    await expect(page.getByText(/saved|updated/i).first()).toBeVisible({ timeout: 20_000 });
    await record("owner profile (saved)", info);
  });

  test("choose a plan", async ({ page }, info) => {
    const record = watch(page);
    await page.goto("/en/owner/subscription");
    await record("owner subscription plans", info);

    await page.getByRole("button", { name: /^choose$/i }).first().click();
    await record("owner plan checkout", info);

    await page.getByRole("button", { name: /^pay /i }).first().click();
    // Whatever happens next — activated, a prompt sent, or refused — is what
    // a real owner would see, so it is recorded before anything is asserted.
    await page.waitForTimeout(8_000);
    await record("owner plan after paying", info);

    await page.goto("/en/owner/subscription");
    await record("owner subscription after attempt", info);
    // The plans are 0 RWF on the deployment under test, so one should be
    // active now. Soft, so the journey carries on — an owner with no plan can
    // still list one car on the free allowance.
    await expect
      .soft(page.getByText(/not on a plan yet/i), "a 0 RWF plan should activate")
      .toHaveCount(0);
  });

  test("list a car", async ({ page }, info) => {
    const record = watch(page);
    await page.goto("/en/owner/fleet/new");
    // A saved draft reopens where it was left; start from the first step.
    const back = page.getByRole("button", { name: /^back$/i });
    while (!(await field(page, "Make").isVisible()) && (await back.isEnabled().catch(() => false))) {
      await back.click();
    }
    await record("car wizard step 1", info);

    // Step 1 — the car
    await field(page, "Make").fill("Toyota");
    await field(page, "Model").fill(`RAV4 (${TEST_PREFIX})`);
    await field(page, "Year").fill("2018");
    await field(page, /colou?r/i).fill("Silver");
    await field(page, /plate/i).fill(`RAB ${String(Date.now()).slice(-3)} T`);
    await field(page, /seats/i).fill("5");
    await page.getByRole("button", { name: next }).click();

    // Step 2 — photos
    await record("car wizard step 2 photos", info);
    const photos = await Promise.all(
      ["Front", "Side", "Interior"].map((c) => makeTestPhoto(page, `${TEST_PREFIX} · ${c}`)),
    );
    await page.locator('input[type="file"]').setInputFiles(
      photos.map((buffer, i) => ({ name: `zd-test-${i}.jpg`, mimeType: "image/jpeg", buffer })),
    );
    // Each photo uploads on its own; continuing before the last one lands is
    // a real thing an impatient owner does, but not what this step tests.
    await expect(page.getByText(/3\/12 added/)).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText(/uploading/i)).toHaveCount(0, { timeout: 90_000 });
    await page.getByRole("button", { name: next }).click();

    // Step 3 — pricing
    await record("car wizard step 3 pricing", info);
    await field(page, /per day.*in.?city/i).fill("40000");
    await field(page, /per day.*outside/i).fill("55000");
    await field(page, /per week.*in.?city/i).fill("250000");
    await field(page, /per week.*outside/i).fill("320000");
    await field(page, /month/i).fill("800000");
    const deposit = field(page, /deposit amount/i);
    if (await deposit.isVisible().catch(() => false)) await deposit.fill("50000");
    await record("car wizard step 3 pricing filled", info);
    await page.getByRole("button", { name: next }).click();

    // Step 4 — availability; the defaults are fine
    await record("car wizard step 4 availability", info);
    await page.getByRole("button", { name: next }).click();

    // Step 5 — fuel policy and pickup
    await record("car wizard step 5 fuel and pickup", info);
    const refuel = field(page, /refuel/i);
    if (await refuel.isVisible().catch(() => false)) await refuel.fill("30000");
    // A custom pickup point needs a neighbourhood; a deployment without any
    // configured can only offer the platform's own locations.
    // The neighbourhood list appears once a pickup name is typed.
    const pickup = field(page, /pickup point/i);
    await pickup.fill(`${TEST_PREFIX} pickup`);
    const hood = field(page, /neighbou?rhood/i);
    const hoods = await hood.locator("option").count().catch(() => 0);
    if (hoods > 1) {
      await hood.selectOption({ index: 1 });
    } else {
      await pickup.fill("");
      test.info().annotations.push({
        type: "finding",
        description: "No neighbourhoods configured: owners cannot add their own pickup point.",
      });
    }
    await page.getByRole("button", { name: /submit for review|publish/i }).click();

    await page.waitForURL(/\/owner\/fleet(?!\/new)/, { timeout: 60_000 });
    await record("owner fleet after listing", info);
    await expect(page.getByText(/RAV4/).first()).toBeVisible();

    const edit = page.locator('a[href*="/owner/fleet/"][href$="/edit"]').first();
    const carId = (await edit.getAttribute("href"))?.match(/fleet\/([^/]+)\/edit/)?.[1];
    expect(carId, "listing id from the fleet page").toBeTruthy();
    saveState({ carId, carTitle: "2018 Toyota RAV4 (ZD TEST)" });
  });
});
