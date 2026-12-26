/**
 * Owner score: how well an owner treats renters, 0 to 100.
 *
 * Worked out daily (app/api/cron/owner-scores) from the last 90 days, so old
 * mistakes fade and an owner can always climb back. Each part is scored 0-100
 * and weighted:
 *
 *   response speed   20%  average time to accept or decline
 *   response rate    15%  requests answered before they lapsed
 *   acceptance       10%  requests accepted
 *   completion       20%  accepted trips that went ahead (owner didn't cancel)
 *   reviews          25%  renters' ratings (last 12 months)
 *   handover photos   5%  trips with the owner's pickup and return photos
 *
 *   clean record      5%  no strikes or lost disputes
 *
 * Each strike or dispute the owner lost takes off 5 points: the first uses up
 * the clean-record 5, further ones come off the rest, 15 points at most.
 *
 * Every part is pulled towards a neutral 70 until there is enough of it to
 * trust, so a new owner starts near the middle rather than at 0 or 100, and
 * one 5-star review or one fast answer cannot put anyone at the top.
 *
 * Renters never see the number. Owners see theirs, with its parts and one tip,
 * on their dashboard; admins see it on the user page. Badges (Top Owner,
 * Rising Owner) and, when the admin turns it on, search order come from it.
 */
import type { OwnerTier, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getPlatformSettings } from "@/lib/platform-settings";
import { syncFeaturedQuietly } from "@/lib/featured";
import { PLAN_BOOST } from "@/lib/search-order";
import {
  averageResponseMinutes,
  answeredRequestSelect,
  type AnsweredRequest,
} from "@/lib/owner-response-time";

export const SCORE_LOOKBACK_DAYS = 90;
export const REVIEW_LOOKBACK_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Where every part starts before there is enough of it to go on. */
export const NEUTRAL = 70;

export const WEIGHTS = {
  speed: 0.2,
  responseRate: 0.15,
  acceptance: 0.1,
  completion: 0.2,
  reviews: 0.25,
  photos: 0.05,
} as const;

export type ScorePart = keyof typeof WEIGHTS;

/** How many requests, trips or reviews a part needs before it counts fully. */
const TRUST_AFTER: Record<ScorePart, number> = {
  speed: 3,
  responseRate: 3,
  acceptance: 3,
  completion: 2,
  reviews: 5,
  photos: 2,
};

/** Answers at or under this many minutes get full marks for speed. */
export const FAST_ANSWER_MINUTES = 30;
/** The clean-record part: 5 of the 100 points, kept while nothing is held against the owner. */
export const CLEAN_RECORD_POINTS = 5;
const PENALTY_EACH = 5;
const PENALTY_MAX = 15;


/** Top Owner: the top 10% of owners with enough completed trips. */
export const TOP_SHARE = 0.1;
export const TOP_MIN_TRIPS = 3;
/** Rising Owner: newer owners (first car live within this many days) doing well. */
export const RISING_MAX_AGE_DAYS = 120;
export const BADGE_MIN_SCORE = 75;
/** Badges are re-checked at most this often. */
export const TIER_RECHECK_DAYS = 28;

export interface OwnerStats {
  /** Requests answered (accepted or declined) or left to lapse. */
  requests: AnsweredRequest[];
  /** The owner's answer window, for scoring speed. */
  windowHours: number;
  completedTrips: number;
  /** Completed trips with the owner's pickup and return photos. */
  tripsWithPhotos: number;
  /** Accepted trips the owner cancelled. */
  ownerCancelled: number;
  /** Ratings (1-5) of visible reviews on the owner's cars. */
  ratings: number[];
  strikes: number;
  disputesLost: number;
}

export interface PartResult {
  /** 0-100 after pulling towards neutral; what the total uses. */
  score: number;
  /** The raw figure behind it, for the scorecard (minutes, %, stars). */
  value: number | null;
  /** How many requests, trips or reviews it is based on. */
  basedOn: number;
}

export interface ScoreResult {
  total: number;
  parts: Record<ScorePart, PartResult>;
  penalty: number;
  /** Which tip to show: the weakest part with data, or a general one. */
  tip: ScorePart | "strikes" | "new" | "great";
}

const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Pull a 0-100 figure towards neutral until `n` reaches the trust level. */
function settle(raw: number | null, n: number, part: ScorePart): number {
  if (raw === null || n === 0) return NEUTRAL;
  const k = TRUST_AFTER[part];
  return (raw * n + NEUTRAL * k) / (n + k);
}

/** Speed score: full marks at 30 minutes or less, none at the whole window. */
export function speedScore(avgMinutes: number, windowHours: number): number {
  const worst = windowHours * 60;
  if (avgMinutes <= FAST_ANSWER_MINUTES) return 100;
  if (avgMinutes >= worst) return 0;
  return (100 * (worst - avgMinutes)) / (worst - FAST_ANSWER_MINUTES);
}

export function computeOwnerScore(s: OwnerStats): ScoreResult {
  const total = s.requests.length;
  const answered = s.requests.filter((r) => r.ownerConfirmedAt || r.ownerRejectedAt).length;
  const accepted = s.requests.filter((r) => r.ownerConfirmedAt).length;
  const avgMinutes = averageResponseMinutes(s.requests);
  const tripsDecided = s.completedTrips + s.ownerCancelled;
  const avgRating = s.ratings.length ? s.ratings.reduce((a, b) => a + b, 0) / s.ratings.length : null;

  const raw: Record<ScorePart, { value: number | null; score: number | null; n: number }> = {
    speed: {
      value: avgMinutes,
      score: avgMinutes === null ? null : speedScore(avgMinutes, s.windowHours),
      n: total,
    },
    responseRate: {
      value: total ? (100 * answered) / total : null,
      score: total ? (100 * answered) / total : null,
      n: total,
    },
    acceptance: {
      value: total ? (100 * accepted) / total : null,
      score: total ? (100 * accepted) / total : null,
      n: total,
    },
    completion: {
      value: tripsDecided ? (100 * s.completedTrips) / tripsDecided : null,
      score: tripsDecided ? (100 * s.completedTrips) / tripsDecided : null,
      n: tripsDecided,
    },
    reviews: {
      value: avgRating === null ? null : round1(avgRating),
      score: avgRating === null ? null : ((avgRating - 1) / 4) * 100,
      n: s.ratings.length,
    },
    photos: {
      value: s.completedTrips ? (100 * s.tripsWithPhotos) / s.completedTrips : null,
      score: s.completedTrips ? (100 * s.tripsWithPhotos) / s.completedTrips : null,
      n: s.completedTrips,
    },
  };

  const parts = {} as Record<ScorePart, PartResult>;
  let weighted = 0;
  for (const part of Object.keys(WEIGHTS) as ScorePart[]) {
    const r = raw[part];
    const score = clamp(settle(r.score, r.n, part));
    parts[part] = {
      score: round1(score),
      value: r.value === null ? null : Math.round(r.value * 10) / 10,
      basedOn: r.n,
    };
    weighted += WEIGHTS[part] * score;
  }

  const penalty = Math.min(PENALTY_MAX, PENALTY_EACH * (s.strikes + s.disputesLost));
  const totalScore = round1(clamp(weighted + CLEAN_RECORD_POINTS - penalty));

  return { total: totalScore, parts, penalty, tip: pickTip(parts, penalty) };
}

/** The one thing worth telling the owner to work on. */
function pickTip(parts: Record<ScorePart, PartResult>, penalty: number): ScoreResult["tip"] {
  if (penalty > 0) return "strikes";
  const withData = (Object.keys(parts) as ScorePart[]).filter((p) => parts[p].basedOn > 0);
  if (withData.length === 0) return "new";
  // The part costing the most points against full marks, weighted.
  const weakest = withData.reduce((a, b) =>
    WEIGHTS[a] * (100 - parts[a].score) >= WEIGHTS[b] * (100 - parts[b].score) ? a : b,
  );
  return parts[weakest].score >= 85 ? "great" : weakest;
}

export interface TierCandidate {
  ownerId: string;
  score: number;
  completedTrips: number;
  hasLiveCar: boolean;
  firstLiveAt: Date | null;
}

/**
 * Which badge each owner has earned now. Top Owner is the top 10% (at least
 * one owner) of those with a live car and enough completed trips; Rising
 * Owner is a newer owner doing well. Both need a score of 75 or more.
 */
export function assignTiers(owners: TierCandidate[], now: Date): Map<string, OwnerTier> {
  const out = new Map<string, OwnerTier>();
  for (const o of owners) out.set(o.ownerId, "NONE");

  const eligible = owners
    .filter((o) => o.hasLiveCar && o.completedTrips >= TOP_MIN_TRIPS && o.score >= BADGE_MIN_SCORE)
    .sort((a, b) => b.score - a.score);
  const topCount = eligible.length ? Math.max(1, Math.ceil(owners.filter((o) => o.hasLiveCar && o.completedTrips >= TOP_MIN_TRIPS).length * TOP_SHARE)) : 0;
  for (const o of eligible.slice(0, topCount)) out.set(o.ownerId, "TOP");

  const risingSince = now.getTime() - RISING_MAX_AGE_DAYS * DAY_MS;
  for (const o of owners) {
    if (out.get(o.ownerId) === "TOP") continue;
    if (
      o.hasLiveCar &&
      o.completedTrips >= 1 &&
      o.score >= BADGE_MIN_SCORE &&
      o.firstLiveAt !== null &&
      o.firstLiveAt.getTime() >= risingSince
    ) {
      out.set(o.ownerId, "RISING");
    }
  }
  return out;
}

// ─── Reading the data ────────────────────────────────────────────────────────

async function gatherStats(
  owner: { id: string; userId: string },
  now: Date,
  windowHours: number,
): Promise<OwnerStats> {
  const since = new Date(now.getTime() - SCORE_LOOKBACK_DAYS * DAY_MS);
  const reviewsSince = new Date(now.getTime() - REVIEW_LOOKBACK_DAYS * DAY_MS);
  const mine = { car: { ownerId: owner.id } } satisfies Prisma.BookingWhereInput;

  const [requests, completed, ownerCancelled, reviews, strikes, disputesLost] = await Promise.all([
    prisma.booking.findMany({
      where: {
        ...mine,
        createdAt: { gte: since },
        OR: [
          { ownerConfirmedAt: { not: null } },
          { ownerRejectedAt: { not: null } },
          { requestExpiredAt: { not: null } },
        ],
      },
      select: answeredRequestSelect,
    }),
    prisma.booking.findMany({
      where: { ...mine, status: "COMPLETED", endDate: { gte: since } },
      select: {
        conditionPhotos: {
          where: { uploadedById: owner.userId },
          select: { isPreTrip: true },
        },
      },
    }),
    prisma.booking.count({
      where: {
        ...mine,
        status: "CANCELLED",
        ownerConfirmedAt: { not: null },
        cancelledById: owner.userId,
        cancelledAt: { gte: since },
      },
    }),
    prisma.review.findMany({
      where: { car: { ownerId: owner.id }, isVisible: true, createdAt: { gte: reviewsSince } },
      select: { overallRating: true },
    }),
    prisma.ownerStrike.count({
      where: { ownerId: owner.id, excusedAt: null, createdAt: { gte: since } },
    }),
    prisma.disputeResolution.count({
      where: {
        outcome: "RESOLVED_FOR_CLIENT",
        resolvedAt: { gte: since },
        dispute: { booking: mine },
      },
    }),
  ]);

  return {
    requests,
    windowHours,
    completedTrips: completed.length,
    tripsWithPhotos: completed.filter(
      (b) => b.conditionPhotos.some((p) => p.isPreTrip) && b.conditionPhotos.some((p) => !p.isPreTrip),
    ).length,
    ownerCancelled,
    ratings: reviews.map((r) => r.overallRating),
    strikes,
    disputesLost,
  };
}

/** Score one owner without saving anything (used by tests and the job). */
export async function scoreOwner(
  owner: { id: string; userId: string },
  now: Date = new Date(),
): Promise<{ result: ScoreResult; stats: OwnerStats }> {
  const { ownerConfirmWindowHours } = await getPlatformSettings();
  const stats = await gatherStats(owner, now, ownerConfirmWindowHours);
  return { result: computeOwnerScore(stats), stats };
}

/**
 * The daily job: score every owner, store it with the response time, and
 * re-check badges for owners whose badge is due. A newly made Top Owner's
 * cars are featured for the admin's number of days.
 */
export async function runOwnerScoreJob(now: Date = new Date()) {
  const settings = await getPlatformSettings();
  // Suspended accounts (erased ones included) have nothing on show; they are
  // scored again from the first night after they're reinstated.
  const owners = await prisma.carOwnerProfile.findMany({
    where: { user: { isSuspended: false } },
    select: {
      id: true,
      userId: true,
      searchPriority: true,
      tier: true,
      tierUpdatedAt: true,
      cars: {
        where: { publishedAt: { not: null } },
        select: { status: true, isActive: true, publishedAt: true },
      },
    },
  });

  const scored: (TierCandidate & { result: ScoreResult; stats: OwnerStats; current: OwnerTier; tierUpdatedAt: Date | null; searchPriority: number })[] = [];
  for (const o of owners) {
    const stats = await gatherStats(o, now, settings.ownerConfirmWindowHours);
    const result = computeOwnerScore(stats);
    const firstLive = o.cars
      .map((c) => c.publishedAt!.getTime())
      .sort((a, b) => a - b)[0];
    scored.push({
      ownerId: o.id,
      score: result.total,
      completedTrips: stats.completedTrips,
      hasLiveCar: o.cars.some((c) => c.status === "LIVE" && c.isActive),
      firstLiveAt: firstLive ? new Date(firstLive) : null,
      result,
      stats,
      current: o.tier,
      tierUpdatedAt: o.tierUpdatedAt,
      searchPriority: o.searchPriority,
    });
  }

  const earned = assignTiers(scored, now);
  const recheckBefore = now.getTime() - TIER_RECHECK_DAYS * DAY_MS;
  let newTop = 0;
  let changedTiers = 0;

  for (const o of scored) {
    const due = !o.tierUpdatedAt || o.tierUpdatedAt.getTime() <= recheckBefore;
    const next = earned.get(o.ownerId) ?? "NONE";
    const tierData: Prisma.CarOwnerProfileUpdateInput = {};
    if (due) {
      tierData.tier = next;
      tierData.tierUpdatedAt = now;
      if (next !== o.current) changedTiers++;
      if (next === "TOP" && o.current !== "TOP" && settings.topOwnerFeaturedDays > 0) {
        tierData.perkFeaturedUntil = new Date(now.getTime() + settings.topOwnerFeaturedDays * DAY_MS);
        newTop++;
      }
    }
    await prisma.carOwnerProfile.update({
      where: { id: o.ownerId },
      data: {
        score: o.result.total,
        scoreBreakdown: { parts: o.result.parts, penalty: o.result.penalty, tip: o.result.tip } as unknown as Prisma.InputJsonValue,
        scoreUpdatedAt: now,
        rankScore: o.result.total + (PLAN_BOOST[o.searchPriority] ?? 0),
        avgResponseTimeMinutes: averageResponseMinutes(o.stats.requests),
        ...tierData,
      },
    });
  }

  if (newTop > 0) await syncFeaturedQuietly();
  return { owners: scored.length, changedTiers, newTop };
}

/** The stored breakdown, read back for the scorecard. */
export function readBreakdown(json: Prisma.JsonValue | null): Pick<ScoreResult, "parts" | "penalty" | "tip"> | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const j = json as Record<string, unknown>;
  if (!j.parts || typeof j.parts !== "object") return null;
  return {
    parts: j.parts as Record<ScorePart, PartResult>,
    penalty: typeof j.penalty === "number" ? j.penalty : 0,
    tip: (j.tip as ScoreResult["tip"]) ?? "new",
  };
}
