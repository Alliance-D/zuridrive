/**
 * Where people land after signing in.
 *
 * The result is pushed through the locale-aware router, which adds the
 * language itself. A destination that already carried one became /en/en/admin
 * and showed the error page.
 */

import { describe, it, expect } from "vitest";
import { resolveLandingPath } from "@/lib/auth/landing";

describe("resolveLandingPath", () => {
  it("drops a locale prefix the router will add again", () => {
    expect(resolveLandingPath("SUPER_ADMIN", "/en/admin")).toBe("/admin");
    expect(resolveLandingPath("CLIENT", "/rw/dashboard/bookings")).toBe(
      "/dashboard/bookings",
    );
  });

  it("checks the role against the path without its locale", () => {
    // "/en/admin" used to look like a public page and was let through.
    expect(resolveLandingPath("CLIENT", "/en/admin")).toBe("/dashboard");
  });

  it("keeps the query string", () => {
    expect(resolveLandingPath("CLIENT", "/en/cars?type=day")).toBe("/cars?type=day");
  });

  it("does not mistake a path that merely starts with the letters", () => {
    expect(resolveLandingPath("CLIENT", "/english-guide")).toBe("/english-guide");
  });

  it("still refuses other sites", () => {
    expect(resolveLandingPath("CLIENT", "//evil.test/en")).toBe("/dashboard");
    expect(resolveLandingPath("CLIENT", "https://evil.test")).toBe("/dashboard");
  });
});

describe("resolveLandingPath and the locale strip", () => {
  it("cannot be turned into a link to another site", () => {
    expect(resolveLandingPath("CLIENT", "/en//evil.test")).toBe("/dashboard");
  });
});

describe("resolveLandingPath and backslashes", () => {
  it("treats /\\ like // (browsers do)", () => {
    expect(resolveLandingPath("CLIENT", "/\\evil.test")).toBe("/dashboard");
    expect(resolveLandingPath("CLIENT", "/en/\\evil.test")).toBe("/dashboard");
  });
});
