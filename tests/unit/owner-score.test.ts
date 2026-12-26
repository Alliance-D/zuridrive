/**
 * The owner score (lib/owner-score.ts) and response time
 * (lib/owner-response-time.ts): what each part rewards, that new owners start
 * in the middle, that thin data can't make anyone top, and who gets a badge.
 */
import { describe, it, expect } from "vitest";
import {
  computeOwnerScore,
  speedScore,
  assignTiers,
  NEUTRAL,
  type OwnerStats,
  type TierCandidate,
} from "@/lib/owner-score";
import { averageResponseMinutes, type AnsweredRequest } from "@/lib/owner-response-time";

const T0 = new Date("2026-12-01T08:00:00Z");
const min = (m: number) => new Date(T0.getTime() + m * 60000);

function accepted(after: number): AnsweredRequest {
  return { paymentConfirmedAt: null, createdAt: T0, ownerConfirmedAt: min(after), ownerRejectedAt: null, requestExpiredAt: null };
}
function declined(after: number): AnsweredRequest {
  return { paymentConfirmedAt: null, createdAt: T0, ownerConfirmedAt: null, ownerRejectedAt: min(after), requestExpiredAt: null };
}
function lapsed(windowHours = 5): AnsweredRequest {
  return { paymentConfirmedAt: null, createdAt: T0, ownerConfirmedAt: null, ownerRejectedAt: null, requestExpiredAt: min(windowHours * 60) };
}

function stats(over: Partial<OwnerStats> = {}): OwnerStats {
  return {
    requests: [],
    windowHours: 5,
    completedTrips: 0,
    tripsWithPhotos: 0,
    ownerCancelled: 0,
    ratings: [],
    strikes: 0,
    disputesLost: 0,
    ...over,
  };
}

describe("response time", () => {
  it("averages answers and counts a lapsed request as the whole window", () => {
    expect(averageResponseMinutes([accepted(10), declined(30)])).toBe(20);
    expect(averageResponseMinutes([accepted(10), lapsed(5)])).toBe(155);
  });

  it("starts the clock when the fee cleared, if it did", () => {
    const r: AnsweredRequest = { ...accepted(90), paymentConfirmedAt: min(60) };
    expect(averageResponseMinutes([r])).toBe(30);
  });

  it("is empty with nothing answered, and never shows 0", () => {
    expect(averageResponseMinutes([])).toBeNull();
    expect(averageResponseMinutes([accepted(0)])).toBe(1);
  });
});

describe("speed score", () => {
  it("gives full marks at 30 minutes and none at the whole window", () => {
    expect(speedScore(10, 5)).toBe(100);
    expect(speedScore(30, 5)).toBe(100);
    expect(speedScore(300, 5)).toBe(0);
    expect(speedScore(165, 5)).toBeCloseTo(50, 0);
  });
});

describe("owner score", () => {
  it("puts a brand-new owner in the middle, with the getting-started tip", () => {
    const r = computeOwnerScore(stats());
    // Every part at neutral, plus the clean-record points.
    expect(r.total).toBe(Math.round((NEUTRAL * 0.95 + 5) * 10) / 10);
    expect(r.total).toBeGreaterThan(65);
    expect(r.total).toBeLessThan(75);
    expect(r.tip).toBe("new");
  });

  it("rewards an owner who answers fast, accepts, completes and is well reviewed", () => {
    const r = computeOwnerScore(
      stats({
        requests: Array.from({ length: 20 }, () => accepted(12)),
        completedTrips: 18,
        tripsWithPhotos: 18,
        ratings: Array.from({ length: 15 }, () => 4.9),
      }),
    );
    expect(r.total).toBeGreaterThan(90);
    expect(r.tip).toBe("great");
  });

  it("does not let one fast answer and one 5-star review make anyone top", () => {
    const r = computeOwnerScore(
      stats({ requests: [accepted(5)], completedTrips: 1, tripsWithPhotos: 1, ratings: [5] }),
    );
    expect(r.parts.reviews.score).toBeLessThan(80);
    expect(r.total).toBeLessThan(85);
  });

  it("marks down requests left to lapse and points at answering them", () => {
    const good = computeOwnerScore(stats({ requests: Array.from({ length: 10 }, () => accepted(20)) }));
    const ignored = computeOwnerScore(
      stats({ requests: [...Array.from({ length: 5 }, () => accepted(20)), ...Array.from({ length: 5 }, () => lapsed())] }),
    );
    expect(ignored.parts.responseRate.value).toBe(50);
    expect(ignored.total).toBeLessThan(good.total - 10);
    expect(["responseRate", "speed"]).toContain(ignored.tip);
  });

  it("treats owner cancellations of accepted trips as a completion problem", () => {
    const r = computeOwnerScore(
      stats({
        requests: Array.from({ length: 10 }, () => accepted(15)),
        completedTrips: 4,
        tripsWithPhotos: 4,
        ownerCancelled: 6,
        ratings: Array.from({ length: 6 }, () => 4.8),
      }),
    );
    expect(r.parts.completion.value).toBe(40);
    expect(r.tip).toBe("completion");
  });

  it("takes 5 points per strike or lost dispute, at most 15", () => {
    const base = stats({ requests: Array.from({ length: 10 }, () => accepted(15)) });
    const clean = computeOwnerScore(base).total;
    expect(clean - computeOwnerScore({ ...base, strikes: 1 }).total).toBeCloseTo(5, 5);
    const many = computeOwnerScore({ ...base, strikes: 3, disputesLost: 2 });
    expect(many.penalty).toBe(15);
    expect(many.tip).toBe("strikes");
  });

  it("stays between 0 and 100", () => {
    const worst = computeOwnerScore(
      stats({
        requests: Array.from({ length: 20 }, () => lapsed()),
        completedTrips: 0,
        ownerCancelled: 10,
        ratings: Array.from({ length: 20 }, () => 1),
        strikes: 5,
      }),
    );
    expect(worst.total).toBeGreaterThanOrEqual(0);
    expect(worst.total).toBeLessThan(25);
  });
});

describe("badges", () => {
  const now = new Date("2026-12-25T00:00:00Z");
  const old = new Date("2025-01-01T00:00:00Z");
  const recent = new Date("2026-11-01T00:00:00Z");
  const owner = (id: string, score: number, completedTrips: number, firstLiveAt: Date | null = old, hasLiveCar = true): TierCandidate => ({
    ownerId: id,
    score,
    completedTrips,
    hasLiveCar,
    firstLiveAt,
  });

  it("makes the top 10% of owners with enough trips Top Owners", () => {
    const owners = Array.from({ length: 20 }, (_, i) => owner(`o${i}`, 76 + i, 5));
    const tiers = assignTiers(owners, now);
    const top = [...tiers].filter(([, t]) => t === "TOP").map(([id]) => id);
    expect(top.sort()).toEqual(["o18", "o19"]);
  });

  it("always has at least one Top Owner once someone qualifies", () => {
    const tiers = assignTiers([owner("a", 90, 3), owner("b", 60, 0)], now);
    expect(tiers.get("a")).toBe("TOP");
    expect(tiers.get("b")).toBe("NONE");
  });

  it("needs 3 completed trips, a live car and a score of 75 for Top Owner", () => {
    const tiers = assignTiers(
      [owner("fewTrips", 99, 2), owner("noCar", 99, 10, old, false), owner("low", 70, 10)],
      now,
    );
    expect(tiers.get("fewTrips")).toBe("NONE");
    expect(tiers.get("noCar")).toBe("NONE");
    expect(tiers.get("low")).toBe("NONE");
  });

  it("gives Rising Owner to a newer owner doing well, not to an established one", () => {
    const tiers = assignTiers(
      [owner("top", 95, 10), owner("new", 80, 1, recent), owner("established", 80, 1, old), owner("newLow", 70, 2, recent)],
      now,
    );
    expect(tiers.get("top")).toBe("TOP");
    expect(tiers.get("new")).toBe("RISING");
    expect(tiers.get("established")).toBe("NONE");
    expect(tiers.get("newLow")).toBe("NONE");
  });
});
