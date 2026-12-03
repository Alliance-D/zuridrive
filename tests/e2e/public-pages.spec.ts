/**
 * Every public page, in every offered language, at phone and desktop size.
 *
 * Read-only — safe to run against production at any time. Each page must load
 * without a server error, a console error, or a failed request; accessibility
 * findings are recorded for the report rather than failing the run.
 */

import { test, expect } from "@playwright/test";
import { watch } from "./support/audit";

const LOCALES = ["en", "rw"] as const;

const PAGES = [
  { path: "", name: "home" },
  { path: "/cars", name: "cars" },
  { path: "/how-it-works", name: "how-it-works" },
  { path: "/list-your-car", name: "list-your-car" },
  { path: "/about", name: "about" },
  { path: "/help", name: "help" },
  { path: "/contact", name: "contact" },
  { path: "/terms", name: "terms" },
  { path: "/privacy", name: "privacy" },
  { path: "/cookies", name: "cookies" },
  { path: "/login", name: "login" },
  { path: "/signup", name: "signup" },
  { path: "/signup/owner", name: "signup-owner" },
];

for (const locale of LOCALES) {
  for (const { path, name } of PAGES) {
    test(`${locale} ${name}`, async ({ page }, testInfo) => {
      const record = watch(page);
      const res = await page.goto(`/${locale}${path}`);
      expect(res?.status(), "page status").toBeLessThan(400);
      await expect(page.locator("body")).not.toContainText("That didn't work.");

      const f = await record(`${locale} ${name}`, testInfo);
      expect.soft(f.consoleErrors, "console errors").toEqual([]);
      expect.soft(f.failedRequests, "failed requests").toEqual([]);
    });
  }

  test(`${locale} car detail (first listed car)`, async ({ page }, testInfo) => {
    await page.goto(`/${locale}/cars`);
    const first = page.locator(`a[href*="/cars/"]`).first();
    test.skip((await first.count()) === 0, "no live cars listed");
    const record = watch(page);
    await first.click();
    await page.waitForURL(/\/cars\/[^/]+$/);
    const f = await record(`${locale} car-detail`, testInfo);
    expect.soft(f.consoleErrors, "console errors").toEqual([]);
    expect.soft(f.failedRequests, "failed requests").toEqual([]);
  });
}

test("unknown page shows the not-found page", async ({ page }) => {
  const res = await page.goto("/en/this-page-does-not-exist");
  expect(res?.status()).toBe(404);
});
