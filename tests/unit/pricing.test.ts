/**
 * Booking price calculation.
 *
 * This is the single most consequential pure function on the platform: it
 * decides what a client is charged, what the owner earns, and what the platform
 * takes. Every one of those is an integer number of francs, and they must add
 * up exactly.
 *
 * The rate follows the length of the trip, and every day is charged at it:
 * 1–6 days the daily price, 7–29 days the weekly price ÷ 7, 30+ days the
 * monthly price ÷ 30. Two earlier bugs live on as tests below: every booking
 * once fell through to the monthly rate, and later a 1-day trip on "weekly"
 * was charged a whole week.
 */

import { describe, it, expect } from "vitest";
import {
  calculateBookingPrice,
  calcDurationDays,
  rentalTypeForDays,
} from "@/lib/booking/pricing";

const MATRIX = {
  perDayInCity: 45_000,
  perDayOutsideCity: 55_000,
  perWeekInCity: 270_000,
  perWeekOutsideCity: 330_000,
  perMonth: 900_000,
  driverSurchargePerDay: 15_000,
  depositAmount: 60_000,
  depositEnabled: true,
};

const day = (n: number) => new Date(2026, 0, n);

function price(overrides: Partial<Parameters<typeof calculateBookingPrice>[0]> = {}) {
  return calculateBookingPrice({
    tripScope: "IN_CITY",
    startDate: day(1),
    endDate: day(4),
    withDriver: false,
    deliveryFee: 0,
    pricingMatrix: MATRIX,
    ...overrides,
  });
}

describe("duration", () => {
  it("counts whole days", () => {
    expect(calcDurationDays(day(1), day(4))).toBe(3);
  });

  it("never returns less than a day", () => {
    expect(calcDurationDays(day(1), day(1))).toBe(1);
    expect(calcDurationDays(day(4), day(1))).toBe(1);
  });

  it("rounds a part-day up", () => {
    const start = new Date(2026, 0, 1, 9, 0);
    const end = new Date(2026, 0, 2, 15, 0); // 30 hours
    expect(calcDurationDays(start, end)).toBe(2);
  });
});

describe("the rate follows the length of the trip", () => {
  it("picks the rate from the number of days", () => {
    expect(rentalTypeForDays(1)).toBe("PER_DAY");
    expect(rentalTypeForDays(6)).toBe("PER_DAY");
    expect(rentalTypeForDays(7)).toBe("PER_WEEK");
    expect(rentalTypeForDays(29)).toBe("PER_WEEK");
    expect(rentalTypeForDays(30)).toBe("PER_MONTH");
    expect(rentalTypeForDays(365)).toBe("PER_MONTH");
  });

  it("under a week uses the daily price", () => {
    const p = price({ startDate: day(1), endDate: day(4) });
    expect(p.rentalType).toBe("PER_DAY");
    expect(p.baseRate).toBe(45_000);
    expect(p.baseAmount).toBe(135_000); // 3 × 45k
  });

  it("a week or more is the weekly price per day, never a rounded-up week", () => {
    const p = price({ startDate: day(1), endDate: day(9) }); // 8 days
    expect(p.rentalType).toBe("PER_WEEK");
    expect(p.baseRate).toBe(38_571); // 270k ÷ 7, to the franc
    expect(p.baseAmount).toBe(38_571 * 8);
  });

  it("30 days or more is the monthly price per day", () => {
    const p = price({ startDate: day(1), endDate: day(1 + 45) });
    expect(p.rentalType).toBe("PER_MONTH");
    expect(p.baseRate).toBe(30_000); // 900k ÷ 30
    expect(p.baseAmount).toBe(1_350_000);
  });

  it("matches the owner's worked example: 40k a day, 210k a week, 8 days = 240k", () => {
    const p = price({
      startDate: day(1),
      endDate: day(9),
      pricingMatrix: { ...MATRIX, perDayInCity: 40_000, perWeekInCity: 210_000 },
    });
    expect(p.baseAmount).toBe(240_000);
  });

  it("ignores a rate the renter tries to choose", () => {
    // A short trip sent as "monthly" must not get the monthly price.
    const p = price({ rentalType: "PER_MONTH", startDate: day(1), endDate: day(4) });
    expect(p.rentalType).toBe("PER_DAY");
    expect(p.baseAmount).toBe(135_000);
    const q = price({ rentalType: "PER_WEEK", startDate: day(1), endDate: day(2) });
    expect(q.baseAmount).toBe(45_000); // 1 day, not a week
  });
});

describe("trip scope", () => {
  it("charges more outside the city, per day", () => {
    const inCity = price({ tripScope: "IN_CITY" });
    const outside = price({ tripScope: "OUTSIDE_CITY" });
    expect(outside.baseRate).toBe(55_000);
    expect(outside.baseAmount).toBeGreaterThan(inCity.baseAmount);
  });

  it("uses the outside-city weekly price for a week outside the city", () => {
    const outside = price({ tripScope: "OUTSIDE_CITY", startDate: day(1), endDate: day(8) });
    expect(outside.baseRate).toBe(47_143); // 330k ÷ 7, to the franc
    expect(outside.baseAmount).toBe(outside.baseRate * 7);
  });

  it("ignores scope from 30 days", () => {
    const a = price({ tripScope: "IN_CITY", endDate: day(31) });
    const b = price({ tripScope: "OUTSIDE_CITY", endDate: day(31) });
    expect(a.baseAmount).toBe(b.baseAmount);
    expect(b.baseRateDetail.scope).toBeNull();
  });
});

describe("driver surcharge", () => {
  it("is charged per day even on a weekly booking", () => {
    const p = price({
      withDriver: true,
      startDate: day(1),
      endDate: day(8),
    });
    expect(p.driverSurchargeTotal).toBe(15_000 * 7);
  });

  it("is zero when no driver is requested", () => {
    expect(price({ withDriver: false }).driverSurchargeTotal).toBe(0);
  });

  it("is commissionable", () => {
    const p = price({ withDriver: true });
    expect(p.commissionableSubtotal).toBe(p.baseAmount + p.driverSurchargeTotal);
  });
});

describe("commission", () => {
  it("takes the default rate off base plus driver", () => {
    const p = price({ withDriver: true, commissionRatePercent: 20 });
    expect(p.commissionAmount).toBe(Math.round(p.commissionableSubtotal * 0.2));
    expect(p.ownerEarnings).toBe(p.commissionableSubtotal - p.commissionAmount);
  });

  it("splits exactly — no francs created or lost", () => {
    for (const rate of [0, 7, 12, 15, 20, 33, 50]) {
      const p = price({ withDriver: true, commissionRatePercent: rate });
      expect(p.commissionAmount + p.ownerEarnings).toBe(p.commissionableSubtotal);
      expect(Number.isInteger(p.commissionAmount)).toBe(true);
      expect(Number.isInteger(p.ownerEarnings)).toBe(true);
    }
  });

  it("gives the owner everything at 0%", () => {
    const p = price({ commissionRatePercent: 0 });
    expect(p.commissionAmount).toBe(0);
    expect(p.ownerEarnings).toBe(p.commissionableSubtotal);
  });
});

describe("delivery fee", () => {
  it("is NOT commissionable — it belongs to the owner", () => {
    const without = price({ deliveryFee: 0 });
    const with_ = price({ deliveryFee: 10_000 });

    expect(with_.commissionableSubtotal).toBe(without.commissionableSubtotal);
    expect(with_.commissionAmount).toBe(without.commissionAmount);
    expect(with_.subtotalBeforeDeposit).toBe(without.subtotalBeforeDeposit + 10_000);
  });
});

describe("deposit", () => {
  it("is never commissionable", () => {
    const p = price();
    // The commissionable base is base + driver only — the deposit is not in it.
    expect(p.commissionableSubtotal).toBe(p.baseAmount + p.driverSurchargeTotal);
    expect(p.commissionAmount).toBe(Math.round(p.commissionableSubtotal * 0.2));
    // Changing the deposit must not change what the platform earns.
    const bigger = price({
      pricingMatrix: { ...MATRIX, depositAmount: 500_000 },
    });
    expect(bigger.commissionAmount).toBe(p.commissionAmount);
    expect(bigger.ownerEarnings).toBe(p.ownerEarnings);
  });

  it("is added to the amount charged now", () => {
    const p = price();
    expect(p.totalChargedNow).toBe(p.subtotalBeforeDeposit + p.depositAmount);
  });

  it("is zero when disabled", () => {
    const p = price({
      pricingMatrix: { ...MATRIX, depositEnabled: false, depositAmount: 0 },
    });
    expect(p.depositAmount).toBe(0);
    expect(p.totalChargedNow).toBe(p.subtotalBeforeDeposit);
  });
});

describe("the totals always reconcile", () => {
  it("holds across a wide range of inputs", () => {
    const types = ["PER_DAY", "PER_WEEK", "PER_MONTH"] as const;
    const scopes = ["IN_CITY", "OUTSIDE_CITY"] as const;

    for (const rentalType of types) {
      for (const tripScope of scopes) {
        for (const withDriver of [true, false]) {
          for (const deliveryFee of [0, 5_000, 12_345]) {
            for (const days of [1, 3, 6, 7, 8, 29, 30, 45]) {
              const p = price({
                rentalType,
                tripScope,
                withDriver,
                deliveryFee,
                startDate: day(1),
                endDate: day(1 + days),
                commissionRatePercent: 20,
              });

              const label = `${rentalType}/${tripScope}/driver=${withDriver}/${days}d`;

              // Commission and owner earnings partition the commissionable base.
              expect(
                p.commissionAmount + p.ownerEarnings,
                `split broke for ${label}`,
              ).toBe(p.commissionableSubtotal);

              // Subtotal is base + driver + delivery.
              expect(p.subtotalBeforeDeposit, `subtotal broke for ${label}`).toBe(
                p.baseAmount + p.driverSurchargeTotal + deliveryFee,
              );

              // Charged now is subtotal + deposit.
              expect(p.totalChargedNow, `total broke for ${label}`).toBe(
                p.subtotalBeforeDeposit + p.depositAmount,
              );

              // Everything is whole francs.
              for (const [key, value] of Object.entries(p)) {
                if (typeof value === "number") {
                  expect(Number.isInteger(value), `${key} not integer for ${label}`).toBe(true);
                }
              }
            }
          }
        }
      }
    }
  });
});

describe("rate detail", () => {
  // Structured rather than a formatted sentence: the sentence is built in the
  // reader's language by PriceBreakdown, and this function has no locale.
  it("describes what was charged", () => {
    const p = price({ startDate: day(1), endDate: day(4) });
    expect(p.baseRateDetail).toEqual({
      unit: "DAY",
      count: 3,
      rate: 45_000,
      scope: "IN_CITY",
    });
  });

  it("drops the city distinction on a monthly rate", () => {
    const p = price({
      startDate: day(1),
      endDate: day(31),
    });
    expect(p.baseRateDetail.unit).toBe("MONTH");
    expect(p.baseRateDetail.scope).toBeNull();
  });

  it("names the driver surcharge only when there is one", () => {
    expect(price({ withDriver: true }).driverSurcharge).toEqual({
      count: 3,
      rate: 15_000,
    });
    expect(price({ withDriver: false }).driverSurcharge).toBeNull();
  });
});
