/**
 * The page matcher in middleware.ts decides which paths get a language
 * prefix. Lose the escaped backslash in it and every path except "/" skips
 * the redirect, so links like /book/<id> or /cars return 404. It has
 * happened twice; this keeps it from happening a third time.
 */

import { describe, it, expect, vi } from "vitest";

vi.mock("next-intl/middleware", () => ({ default: () => () => new Response(null) }));

const { config } = await import("@/middleware");

describe("middleware matcher", () => {
  // The page pattern is a plain regular expression group, so it can be tried directly.
  const pages = new RegExp(`^${config.matcher[0]}$`);

  it("sends unprefixed pages through the language redirect", () => {
    for (const path of ["/book/cmsn6jaof000pe5r7baebzqvr", "/cars", "/login", "/owner/onboarding", "/en/cars"]) {
      expect(pages.test(path), path).toBe(true);
    }
  });

  it("leaves files, Next internals and the API alone", () => {
    for (const path of ["/icon.svg", "/images/photos/rav4-hills.jpg", "/_next/static/chunk.js", "/api/bookings"]) {
      expect(pages.test(path), path).toBe(false);
    }
  });
});
