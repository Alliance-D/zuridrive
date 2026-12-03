/**
 * Small helpers for driving the UI.
 *
 * field(): several forms render <label> beside their input without linking
 * the two (no htmlFor, input not nested), so getByLabel cannot find them.
 * That is an accessibility defect in its own right and is reported as one;
 * this finds the control in the same wrapper as the visible label until it is
 * fixed, after which getByLabel will work and this can go.
 */

import { type Page, type Locator, expect } from "@playwright/test";

export function field(scope: Page | Locator, label: string | RegExp): Locator {
  const labelEl =
    typeof label === "string"
      ? scope.locator("label").filter({ hasText: new RegExp(`^\\s*${escape(label)}\\s*$`) })
      : scope.locator("label").filter({ hasText: label });
  return scope
    .locator("div")
    .filter({ has: labelEl })
    .last()
    .locator("input, select, textarea")
    .first();
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Sign in through the real login form with phone and password. */
export async function signIn(page: Page, phone: string, password: string, locale = "en") {
  await page.goto(`/${locale}/login`);
  await page.locator('input[type="tel"]').first().fill(phone);
  await page.locator('input[type="password"]').first().fill(password);
  // The navbar has a "Sign In" link too; the form's button comes after it.
  await page.getByRole("button", { name: /^sign in$/i }).last().click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
}

/** A JPEG of a plain card with a caption, made in the browser — no binary fixtures in the repo. */
export async function makeTestPhoto(page: Page, caption: string): Promise<Buffer> {
  const tmp = await page.context().newPage();
  await tmp.setViewportSize({ width: 1200, height: 800 });
  await tmp.setContent(
    `<body style="margin:0;display:grid;place-items:center;height:100vh;background:#1B4332;color:#fff;font:600 64px system-ui">${caption}</body>`,
  );
  const shot = await tmp.screenshot({ type: "jpeg", quality: 80 });
  await tmp.close();
  return shot;
}

/**
 * Work through the condition-photo uploader: one photo per step, Next until
 * the last step, then Submit. Optional steps are skipped.
 */
export async function uploadConditionPhotos(page: Page, caption: string) {
  const submit = page.getByRole("button", { name: /submit photos|required remaining/i });
  const nextBtn = page.getByRole("button", { name: /^next$/i });
  const upload = async (step: number) => {
    await page.locator('input[type="file"]').setInputFiles({
      name: `zd-test-${step}.jpg`,
      mimeType: "image/jpeg",
      buffer: await makeTestPhoto(page, `${caption} · ${step + 1}`),
    });
    await expect(page.getByText(/uploading/i)).toHaveCount(0, { timeout: 60_000 });
  };

  await expect(submit.or(nextBtn).first()).toBeVisible();
  for (let step = 0; step < 10; step++) {
    if ((await submit.count()) > 0) {
      // Last step: upload if something is still required, then submit.
      if (await submit.isDisabled()) await upload(step);
      await expect(submit).toBeEnabled({ timeout: 30_000 });
      await submit.click();
      return;
    }
    // Next is disabled until a required step has its photo.
    if (await nextBtn.isDisabled()) await upload(step);
    await nextBtn.click();
  }
  throw new Error("photo uploader did not reach Submit");
}
