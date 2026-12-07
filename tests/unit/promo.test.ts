import { describe, it, expect } from "vitest";
import { discountFor, kigaliMonthStart, normalizeCode, describeDiscount } from "@/lib/promo";
import { audiencesFor, safeLink } from "@/lib/promotions";
import { PromotionInput, PromoCodeInput, changes } from "@/lib/admin/promotion-input";

describe("discountFor", () => {
  it("takes a percentage, rounded down, capped by the most off", () => {
    expect(discountFor({ discountType: "PERCENT", discountValue: 15, maxDiscount: null }, 9_999)).toBe(1_499);
    expect(discountFor({ discountType: "PERCENT", discountValue: 50, maxDiscount: 2_000 }, 10_000)).toBe(2_000);
  });
  it("never takes more than the fee, and nothing off no fee", () => {
    expect(discountFor({ discountType: "FIXED", discountValue: 5_000, maxDiscount: null }, 3_000)).toBe(3_000);
    expect(discountFor({ discountType: "FIXED", discountValue: 5_000, maxDiscount: null }, 0)).toBe(0);
  });
});

describe("normalizeCode", () => {
  it("keeps upper-case letters and digits only", () => {
    expect(normalizeCode(" summer-26 ")).toBe("SUMMER26");
  });
});

describe("kigaliMonthStart", () => {
  it("is midnight on the 1st in Kigali, 22:00 UTC the day before", () => {
    expect(kigaliMonthStart(new Date("2026-12-15T10:00:00Z")).toISOString()).toBe("2026-11-30T22:00:00.000Z");
    // 23:30 UTC on 30 November is already 1 December in Kigali.
    expect(kigaliMonthStart(new Date("2026-11-30T23:30:00Z")).toISOString()).toBe("2026-11-30T22:00:00.000Z");
  });
});

describe("describeDiscount", () => {
  it("reads naturally", () => {
    expect(describeDiscount({ discountType: "PERCENT", discountValue: 10, maxDiscount: 5000, currency: "RWF" })).toBe("10%, up to RWF 5,000");
    expect(describeDiscount({ discountType: "FIXED", discountValue: 2000, maxDiscount: null, currency: "RWF" })).toBe("RWF 2,000");
  });
});

describe("safeLink", () => {
  it("allows paths on this site and https addresses only", () => {
    expect(safeLink("/cars?category=SUV")).toBe("/cars?category=SUV");
    expect(safeLink("https://zuridrive.rw/x")).toBe("https://zuridrive.rw/x");
    expect(safeLink("//evil.example")).toBeNull();
    expect(safeLink("/\\evil.example")).toBeNull();
    expect(safeLink("javascript:alert(1)")).toBeNull();
    expect(safeLink("http://insecure.example")).toBeNull();
    expect(safeLink("  ")).toBeNull();
  });
});

describe("audiencesFor", () => {
  it("matches visitors to audiences", () => {
    expect(audiencesFor(null)).toEqual(["EVERYONE", "SIGNED_OUT"]);
    expect(audiencesFor("CLIENT")).toEqual(["EVERYONE", "RENTERS"]);
    expect(audiencesFor("OWNER")).toEqual(["EVERYONE", "OWNERS"]);
    expect(audiencesFor("SUPER_ADMIN")).toEqual(["EVERYONE"]);
  });
});

const promotion = {
  name: "December",
  placement: "BANNER",
  audience: "EVERYONE",
  pages: ["home"],
  titleEn: "Holiday trips",
  titleRw: "Ingendo z'iminsi mikuru",
  startsAt: "2026-12-01T00:00:00+02:00",
};

describe("PromotionInput", () => {
  it("accepts a complete promotion and tidies the code", () => {
    const r = PromotionInput.safeParse({ ...promotion, promoCode: "xmas-26", bodyEn: "" });
    expect(r.success && r.data.promoCode).toBe("XMAS26");
    expect(r.success && r.data.bodyEn).toBeNull();
  });
  it("refuses an unsafe link, a missing Kinyarwanda title and an end before the start", () => {
    expect(PromotionInput.safeParse({ ...promotion, linkUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(PromotionInput.safeParse({ ...promotion, titleRw: " " }).success).toBe(false);
    expect(PromotionInput.safeParse({ ...promotion, endsAt: "2026-11-30T23:59:59+02:00" }).success).toBe(false);
  });
  it("drops pages from a home card, which is only on the home page", () => {
    const r = PromotionInput.safeParse({ ...promotion, placement: "HOME_CARD", pages: ["cars"] });
    expect(r.success && r.data.pages).toEqual([]);
  });
});

describe("PromoCodeInput", () => {
  const code = { code: "save10", discountType: "PERCENT", discountValue: 10, startsAt: "2026-12-01T00:00:00+02:00" };
  it("accepts a code and normalises it", () => {
    const r = PromoCodeInput.safeParse(code);
    expect(r.success && r.data.code).toBe("SAVE10");
  });
  it("refuses over 100% and codes that are too short", () => {
    expect(PromoCodeInput.safeParse({ ...code, discountValue: 101 }).success).toBe(false);
    expect(PromoCodeInput.safeParse({ ...code, code: "ab" }).success).toBe(false);
  });
});

describe("changes", () => {
  it("lists only what changed, with dates as text", () => {
    const d = new Date("2026-12-01T00:00:00Z");
    expect(changes({ a: 1, b: d, c: "x" }, { a: 1, b: new Date("2026-12-02T00:00:00Z"), c: "x" })).toEqual({
      previous: { b: d.toISOString() },
      next: { b: "2026-12-02T00:00:00.000Z" },
      changed: ["b"],
    });
  });
});
