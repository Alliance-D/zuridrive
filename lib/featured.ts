// =============================================================================
// ZuriDrive — Featured cars
//
// A car is featured (Car.isFeatured, shown first and tagged) when it is live
// and either
//   • an admin picked it, and the pick hasn't passed its end date, or
//   • its owner's active plan includes featuring (SubscriptionPlan.isFeatured)
//     and "Add cars automatically" is on in the settings, or
//   • its owner was just made a Top Owner and the perk's days haven't passed
//     (CarOwnerProfile.perkFeaturedUntil, set by lib/owner-score.ts),
// and it is within the first `featuredMax` by featuredRank.
//
// isFeatured is derived, so the many queries that order by it stay simple
// SQL. syncFeatured() is the only thing that writes it. Run it after anything
// that can change the answer: an admin pick, a featuring setting, a plan
// change, a car going live or coming down. The hourly cron runs it too, which
// is what ends picks on their end date.
// =============================================================================

import { prisma } from "@/lib/db";
import { getPlatformSettings } from "@/lib/platform-settings";

/** Cars in the home page's Featured row. */
export const HOME_ROW_SIZE = 4;

/** Live, active cars whose owner has an active plan that includes featuring. */
const planIncludesFeaturing = {
  owner: {
    subscriptions: {
      some: { status: { in: ["ACTIVE" as const, "TRIAL" as const] }, plan: { isFeatured: true } },
    },
  },
};

export async function syncFeatured(now: Date = new Date()): Promise<{ featured: string[]; overLimit: string[] }> {
  const settings = await getPlatformSettings();

  // Picks past their end date stop being picks.
  await prisma.car.updateMany({
    where: { featuredByAdmin: true, featuredUntil: { lte: now } },
    data: { featuredByAdmin: false, featuredUntil: null },
  });

  const candidates = await prisma.car.findMany({
    where: {
      status: "LIVE",
      isActive: true,
      OR: [
        { featuredByAdmin: true },
        ...(settings.featuredFromPlans ? [planIncludesFeaturing] : []),
        { owner: { perkFeaturedUntil: { gt: now } } },
      ],
    },
    select: { id: true, featuredRank: true, isFeatured: true, publishedAt: true },
  });

  // Ranked cars keep their order; new ones join at the end, oldest listing first.
  candidates.sort((a, b) => {
    if (a.featuredRank !== null && b.featuredRank !== null) return a.featuredRank - b.featuredRank;
    if (a.featuredRank !== null) return -1;
    if (b.featuredRank !== null) return 1;
    return (a.publishedAt?.getTime() ?? 0) - (b.publishedAt?.getTime() ?? 0);
  });

  const ids = candidates.map((c) => c.id);
  const featured = ids.slice(0, Math.max(0, settings.featuredMax));
  const featuredSet = new Set(featured);

  await prisma.$transaction([
    // Anything no longer a candidate loses its place.
    prisma.car.updateMany({
      where: { id: { notIn: ids }, OR: [{ isFeatured: true }, { featuredRank: { not: null } }] },
      data: { isFeatured: false, featuredRank: null },
    }),
    // Candidates are numbered 1, 2, 3… with no gaps.
    ...candidates
      .map((c, i) => ({ c, rank: i + 1, on: featuredSet.has(c.id) }))
      .filter(({ c, rank, on }) => c.featuredRank !== rank || c.isFeatured !== on)
      .map(({ c, rank, on }) => prisma.car.update({ where: { id: c.id }, data: { featuredRank: rank, isFeatured: on } })),
  ]);

  return { featured, overLimit: ids.slice(featured.length) };
}

/** Run syncFeatured without letting a failure break the action that triggered it. */
export async function syncFeaturedQuietly(): Promise<void> {
  try {
    await syncFeatured();
  } catch (error) {
    console.error("[featured] sync failed:", error);
  }
}

/**
 * Move a featured car up or down one place. Ranks are swapped with the
 * neighbour, so the order stays 1, 2, 3… Returns false at either end.
 */
export async function moveFeatured(carId: string, direction: "up" | "down"): Promise<boolean> {
  const car = await prisma.car.findUnique({ where: { id: carId }, select: { featuredRank: true } });
  if (!car?.featuredRank) return false;
  const neighbour = await prisma.car.findFirst({
    where: { featuredRank: direction === "up" ? car.featuredRank - 1 : car.featuredRank + 1 },
    select: { id: true, featuredRank: true },
  });
  if (!neighbour?.featuredRank) return false;
  await prisma.$transaction([
    prisma.car.update({ where: { id: carId }, data: { featuredRank: neighbour.featuredRank } }),
    prisma.car.update({ where: { id: neighbour.id }, data: { featuredRank: car.featuredRank } }),
  ]);
  await syncFeatured();
  return true;
}
