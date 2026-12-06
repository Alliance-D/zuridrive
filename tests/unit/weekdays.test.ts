/**
 * Kigali calendar days and open weekdays (lib/booking/weekdays).
 *
 * An owner who rents "weekends only" must never be sent a Tuesday, and the
 * owner's calendar, search, the date picker and the booking endpoint must all
 * agree on which day a moment falls on. Kigali is UTC+2, so late evening UTC
 * is already tomorrow there.
 */

import { describe, it, expect } from "vitest";
import {
  EVERY_DAY, WEEKENDS, WEEKDAYS_ONLY,
  dayKey, dayStart, dayEnd, weekdayOfKey, tripDayKeys, firstClosedDay, isOpenWeekday,
} from "@/lib/booking/weekdays";

describe("Kigali calendar days", () => {
  it("rolls over at midnight Kigali time, not UTC", () => {
    expect(dayKey(new Date("2026-12-11T21:59:00Z"))).toBe("2026-12-11");
    expect(dayKey(new Date("2026-12-11T22:00:00Z"))).toBe("2026-12-12");
  });

  it("a day runs from 00:00 to 23:59:59.999 in Kigali", () => {
    expect(dayStart("2026-12-12").toISOString()).toBe("2026-12-11T22:00:00.000Z");
    expect(dayEnd("2026-12-12").toISOString()).toBe("2026-12-12T21:59:59.999Z");
  });

  it("knows the weekday", () => {
    expect(weekdayOfKey("2026-12-12")).toBe(6); // Saturday
    expect(weekdayOfKey("2026-12-13")).toBe(0); // Sunday
  });

  it("lists every day a trip touches, pickup and return included", () => {
    const keys = tripDayKeys(new Date("2026-12-12T08:00:00+02:00"), new Date("2026-12-14T08:00:00+02:00"));
    expect(keys).toEqual(["2026-12-12", "2026-12-13", "2026-12-14"]);
  });
});

describe("open weekdays", () => {
  it("presets are the days they say", () => {
    expect([0, 1, 2, 3, 4, 5, 6].filter((d) => isOpenWeekday(WEEKENDS, d))).toEqual([0, 6]);
    expect([0, 1, 2, 3, 4, 5, 6].filter((d) => isOpenWeekday(WEEKDAYS_ONLY, d))).toEqual([1, 2, 3, 4, 5]);
  });

  it("every day open never blocks", () => {
    expect(firstClosedDay(EVERY_DAY, new Date("2026-12-01"), new Date("2026-12-31"))).toBeNull();
  });

  it("a weekend trip fits a weekends-only car", () => {
    const sat = new Date("2026-12-12T09:00:00+02:00");
    const sun = new Date("2026-12-13T18:00:00+02:00");
    expect(firstClosedDay(WEEKENDS, sat, sun)).toBeNull();
  });

  it("returning on Monday doesn't fit a weekends-only car", () => {
    const sat = new Date("2026-12-12T09:00:00+02:00");
    const mon = new Date("2026-12-14T09:00:00+02:00");
    expect(firstClosedDay(WEEKENDS, sat, mon)).toBe("2026-12-14");
  });
});

describe("notice", () => {
  it("is met only when pickup is far enough away", async () => {
    const { noticeMet } = await import("@/lib/booking/notice");
    const now = new Date("2026-12-12T08:00:00+02:00");
    expect(noticeMet(new Date("2026-12-12T12:00:00+02:00"), 3, now)).toBe(true);
    expect(noticeMet(new Date("2026-12-12T10:00:00+02:00"), 3, now)).toBe(false);
    expect(noticeMet(new Date("2026-12-12T08:30:00+02:00"), 0, now)).toBe(true);
  });
});

describe("day arithmetic for the renter's calendar", () => {
  it("moves across month ends and lands on noon Kigali", async () => {
    const { addDays, dayNoon } = await import("@/lib/booking/weekdays");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(dayNoon("2026-12-12").toISOString()).toBe("2026-12-12T10:00:00.000Z");
  });
});
