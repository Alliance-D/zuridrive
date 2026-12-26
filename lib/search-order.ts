/**
 * Owner score in search order.
 *
 * When the admin turns on "Order search by owner score" (PlatformSettings.
 * rankBySearchScore), cars are sorted by their owner's rankScore: the owner
 * score (lib/owner-score.ts) plus a fixed boost for Pro and Premium plans, so
 * paying still helps but cannot keep a poor owner above a great one. It slots
 * in after featured cars and replaces plan placement. Owners not scored yet
 * come last among the rest.
 *
 * With the setting off, every list keeps the order it had before.
 */
import type { Prisma } from "@prisma/client";

type CarOrder = Prisma.CarOrderByWithRelationInput;

/** Search boost for paid plans, by CarOwnerProfile.searchPriority (1 Premium, 2 Pro). */
export const PLAN_BOOST: Record<number, number> = { 1: 10, 2: 5 };

export const BY_OWNER_SCORE: CarOrder = { owner: { rankScore: { sort: "desc", nulls: "last" } } };

/**
 * The order to use: `featured` first (if any), then the owner score when on,
 * otherwise the list's usual `rest`, and newest last either way.
 */
export function withOwnerScore(
  rankBySearchScore: boolean,
  featured: CarOrder[],
  rest: CarOrder[],
): CarOrder[] {
  return rankBySearchScore
    ? [...featured, BY_OWNER_SCORE, { publishedAt: "desc" }]
    : [...featured, ...rest];
}
