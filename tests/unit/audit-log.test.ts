/**
 * Reading the audit log (lib/audit-log): the before → after line and the CSV.
 *
 * The CSV is opened in spreadsheets, and reasons are typed by people, so a
 * reason like "=HYPERLINK(...)" must arrive as text, never as a formula.
 */

import { describe, it, expect } from "vitest";
import { beforeAfter, csvCell, toCsv, categoryOf, actionsIn } from "@/lib/audit-log";

describe("before → after", () => {
  it("lists only the settings that changed", () => {
    const line = beforeAfter({
      previous: { creditExpiryDays: 30, ownerStrikeLimit: 3, updatedAt: "a" },
      next: { creditExpiryDays: 45, ownerStrikeLimit: 3, updatedAt: "b" },
    });
    expect(line).toBe("Credit expiry days: 30 → 45");
  });

  it("uses a plan change list as it was written", () => {
    expect(beforeAfter({ changes: ["Pro booking fee %: 20 → 18"] })).toBe("Pro booking fee %: 20 → 18");
  });

  it("is empty when the entry stored no old value", () => {
    expect(beforeAfter({ bookingRef: "ZD-1" })).toBeNull();
    expect(beforeAfter(null)).toBeNull();
  });
});

describe("CSV export", () => {
  it("never lets a cell run as a formula", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell("+250780000000")).toBe("'+250780000000");
    expect(csvCell("@sum")).toBe("'@sum");
  });

  it("quotes commas and keeps plain text as it is", () => {
    expect(csvCell("a, b")).toBe("\"a, b\"");
    expect(csvCell("Paid")).toBe("Paid");
    expect(csvCell(42)).toBe("42");
  });

  it("starts with a byte-order mark so Excel reads Kinyarwanda correctly", () => {
    expect(toCsv(["A"], [["x"]]).charCodeAt(0)).toBe(0xfeff);
  });
});

describe("categories", () => {
  it("puts money actions under Money", () => {
    expect(categoryOf("DEPOSIT_RELEASED")).toBe("money");
    expect(actionsIn("money")).toContain("PAYMENT_REFUNDED");
    expect(actionsIn("money")).not.toContain("CAR_FEATURED");
  });
});
