// =============================================================================
// ZuriDrive — Referrals
//
// Credit, not points. Everyone can share an invite link (/r/CODE).
//
//   • A friend who joins to rent gets welcome credit straight away, which comes
//     off their first booking fee. When they finish a first trip, the person
//     who invited them gets credit too.
//   • A friend who joins to list cars earns the person who invited them free
//     plan months, once the friend has finished a first booking as an owner.
//     If that person has no owner account, they get credit instead.
//
// Rewards are paid by settleReferrals(), run hourly by /api/cron/referrals.
// A referral that has not paid out within referralQualifyDays expires.
//
// Guards against someone inviting themselves:
//   • the friend's number can't be one the inviter uses (phone or MoMo);
//   • a trip with the inviter's own car, or the inviter as the renter, never
//     counts;
//   • each person can be invited once, and one trip pays out once.
// Limits: referralMaxPerMonth rewards per person per Kigali month, and all
// referral credit shares the monthly limit with promo codes
// (PlatformSetting.promoMonthlyCap, lib/promo.ts). A reward that would pass
// either limit waits and is tried again on the next run.
//
// Switching referrals off stops new invites. Friends already invited still get
// what they were promised.
// =============================================================================

import { randomInt } from "crypto";
import type { Prisma, Referral, ReferralKind } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getPlatformSettings, type PlatformSettings } from "@/lib/platform-settings";
import { kigaliMonthStart, promoSpentThisMonth } from "@/lib/promo";
import { activateSubscription, BILLING_PERIOD_DAYS } from "@/lib/subscriptions/checkout";
import { createNotification } from "@/lib/notifications";
import { formatMoney } from "@/lib/currency";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

const DAY = 864e5;

/** Referral credit is in RWF, the currency the settings' amounts are in. */
export const REFERRAL_CURRENCY = "RWF";

// ─── Codes ───────────────────────────────────────────────────────────────────

/** No 0/O, 1/I/L: codes get read aloud and typed from SMS. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;

export function makeReferralCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/** Upper case, letters and digits only. */
export function normalizeReferralCode(raw: string | null | undefined): string {
  return (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
}

/** This person's code, made the first time they need one. */
export async function ensureReferralCode(userId: string): Promise<string> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { referralCode: true } });
  if (user.referralCode) return user.referralCode;
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = makeReferralCode();
    try {
      // Guarded, so two tabs opening the page at once keep one code.
      const set = await prisma.user.updateMany({ where: { id: userId, referralCode: null }, data: { referralCode: code } });
      if (set.count === 1) return code;
      const again = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { referralCode: true } });
      if (again.referralCode) return again.referralCode;
    } catch (error) {
      // Taken by someone else: try another.
      if ((error as { code?: string }).code !== "P2002") throw error;
    }
  }
  throw new Error("Could not make a referral code");
}

/** Who a code belongs to, for the signup page's "invited by" line. */
export async function findReferrer(rawCode: string | null | undefined) {
  const code = normalizeReferralCode(rawCode);
  if (code.length < 4) return null;
  const user = await prisma.user.findUnique({
    where: { referralCode: code },
    select: { id: true, name: true, isSuspended: true, carOwnerProfile: { select: { id: true } } },
  });
  if (!user || user.isSuspended) return null;
  return { id: user.id, code, firstName: firstName(user.name), isOwner: !!user.carOwnerProfile };
}

/** "Aline Uwase" → "Aline". Friends see no more than this. */
export function firstName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}

// ─── Same person on both sides ───────────────────────────────────────────────

/**
 * Last nine digits, so +250 788 123 456, 0788123456 and 788123456 compare
 * equal however the number was typed.
 */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(-9) : null;
}

/** True when any number on one side is also on the other. */
export function sharesNumber(a: Array<string | null | undefined>, b: Array<string | null | undefined>): boolean {
  const left = new Set(a.map(phoneKey).filter(Boolean));
  return b.some((n) => {
    const k = phoneKey(n);
    return k !== null && left.has(k);
  });
}

async function numbersOf(db: Db, userId: string): Promise<string[]> {
  const u = await db.user.findUnique({
    where: { id: userId },
    select: { phone: true, carOwnerProfile: { select: { momoNumber: true } } },
  });
  return [u?.phone, u?.carOwnerProfile?.momoNumber].filter((n): n is string => !!n);
}

// ─── Joining with a code ─────────────────────────────────────────────────────

export const BLOCK_SAME_NUMBER = "Uses the same phone or MoMo number as the person who invited them";
export const BLOCK_OWN_CAR = "First trip was with a car owned by the person who invited them";
export const BLOCK_OWN_RENTER = "First booking was made by the person who invited them";

/**
 * Records that a new account joined with someone's code, and gives a renter
 * their welcome credit. Called at signup, after the account exists. Returns
 * null when the code doesn't count (unknown, own code, referrals off).
 *
 * Never throws for a bad code: a typo in an invite must not stop someone
 * signing up.
 */
export async function recordReferral(
  opts: { code: string | null | undefined; refereeId: string; kind: ReferralKind },
  now: Date = new Date(),
): Promise<{ referral: Referral; welcome: number } | null> {
  const settings = await getPlatformSettings();
  if (!settings.referralsEnabled) return null;
  const referrer = await findReferrer(opts.code);
  if (!referrer || referrer.id === opts.refereeId) return null;

  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.referral.findUnique({ where: { refereeId: opts.refereeId } });
      if (existing) return null;

      const same = sharesNumber(await numbersOf(tx, referrer.id), await numbersOf(tx, opts.refereeId));
      let referral = await tx.referral.create({
        data: {
          referrerId: referrer.id,
          refereeId: opts.refereeId,
          kind: opts.kind,
          status: same ? "BLOCKED" : "PENDING",
          blockedReason: same ? BLOCK_SAME_NUMBER : null,
          expiresAt: new Date(now.getTime() + settings.referralQualifyDays * DAY),
        },
      });

      let welcome = 0;
      if (!same && opts.kind === "RENTER") {
        const given = await giveWelcome(tx, referral, settings, now);
        if (given) {
          referral = given.referral;
          welcome = given.amount;
        }
      }
      return { referral, welcome };
    });
  } catch (error) {
    // Two signups racing on the same person: the unique refereeId wins.
    if ((error as { code?: string }).code === "P2002") return null;
    throw error;
  }
}

/** Room left under the shared monthly limit, or Infinity with no limit. */
async function roomUnderCap(db: Db, settings: PlatformSettings, now: Date): Promise<number> {
  if (settings.promoMonthlyCap == null) return Infinity;
  return settings.promoMonthlyCap - (await promoSpentThisMonth(db, now));
}

async function issueCredit(
  tx: Tx,
  opts: { userId: string; amount: number; reason: "REFERRAL_WELCOME" | "REFERRAL_REWARD"; settings: PlatformSettings; note: string },
  now: Date,
) {
  return tx.renterCredit.create({
    data: {
      userId: opts.userId,
      amount: opts.amount,
      remaining: opts.amount,
      currency: REFERRAL_CURRENCY,
      reason: opts.reason,
      note: opts.note,
      expiresAt: new Date(now.getTime() + opts.settings.referralCreditExpiryDays * DAY),
    },
  });
}

/** Welcome credit for a friend who joined to rent, if the monthly limit allows. */
async function giveWelcome(
  tx: Tx,
  referral: Referral,
  settings: PlatformSettings,
  now: Date,
): Promise<{ referral: Referral; amount: number } | null> {
  const amount = settings.referralWelcomeAmount;
  if (amount <= 0 || referral.welcomeCreditId) return null;
  if ((await roomUnderCap(tx, settings, now)) < amount) return null;

  const credit = await issueCredit(
    tx,
    { userId: referral.refereeId, amount, reason: "REFERRAL_WELCOME", settings, note: `Referral ${referral.id}` },
    now,
  );
  // Guarded, so a retry can never give a second welcome.
  const set = await tx.referral.updateMany({
    where: { id: referral.id, welcomeCreditId: null },
    data: { welcomeCreditId: credit.id },
  });
  if (set.count === 0) throw new Error("Welcome credit already given");
  return { referral: { ...referral, welcomeCreditId: credit.id }, amount };
}

// ─── Paying out ──────────────────────────────────────────────────────────────

type Qualifying = { bookingId: string } | { blocked: string } | null;

/** The friend's first finished trip that counts, if any. */
async function qualifyingTrip(db: Db, referral: Referral, referrerNumbers: string[]): Promise<Qualifying> {
  if (referral.kind === "RENTER") {
    const trips = await db.booking.findMany({
      where: { clientId: referral.refereeId, status: "COMPLETED" },
      orderBy: { tripEndedAt: "asc" },
      take: 10,
      select: {
        id: true,
        car: { select: { owner: { select: { userId: true, momoNumber: true, user: { select: { phone: true } } } } } },
      },
    });
    for (const trip of trips) {
      const owner = trip.car.owner;
      if (owner.userId === referral.referrerId || sharesNumber(referrerNumbers, [owner.user.phone, owner.momoNumber])) {
        return { blocked: BLOCK_OWN_CAR };
      }
      return { bookingId: trip.id };
    }
    return null;
  }

  // OWNER: a finished booking on one of the friend's cars.
  const trips = await db.booking.findMany({
    where: { status: "COMPLETED", car: { owner: { userId: referral.refereeId } } },
    orderBy: { tripEndedAt: "asc" },
    take: 10,
    select: { id: true, clientId: true, client: { select: { phone: true } } },
  });
  for (const trip of trips) {
    if (trip.clientId === referral.referrerId || sharesNumber(referrerNumbers, [trip.client.phone])) {
      return { blocked: BLOCK_OWN_RENTER };
    }
    return { bookingId: trip.id };
  }
  return null;
}

/**
 * Free plan months for an owner who invited an owner. Extends a live plan;
 * with none, starts the plan they last had (or the cheapest paid one) as a
 * free trial, which keeps the finance figures honest: nobody paid for it.
 */
async function giveFreeMonths(tx: Tx, ownerProfileId: string, months: number, now: Date): Promise<string | null> {
  const days = months * BILLING_PERIOD_DAYS;
  const live = await tx.ownerSubscription.findFirst({
    where: { ownerId: ownerProfileId, status: { in: ["ACTIVE", "TRIAL"] }, expiresAt: { gt: now } },
    orderBy: { expiresAt: "desc" },
  });
  if (live) {
    await tx.ownerSubscription.update({
      where: { id: live.id },
      data: { expiresAt: new Date(live.expiresAt.getTime() + days * DAY) },
    });
    return live.id;
  }

  const last = await tx.ownerSubscription.findFirst({
    where: { ownerId: ownerProfileId, plan: { isActive: true } },
    orderBy: { createdAt: "desc" },
    select: { planId: true },
  });
  const planId =
    last?.planId ??
    (await tx.subscriptionPlan.findFirst({
      where: { isActive: true, priceMonthly: { gt: 0 } },
      orderBy: { priceMonthly: "asc" },
      select: { id: true },
    }))?.id;
  if (!planId) return null;

  const sub = await tx.ownerSubscription.create({
    data: { ownerId: ownerProfileId, planId, status: "PENDING_PAYMENT", expiresAt: now, overrideNote: "Referral reward" },
  });
  await activateSubscription(tx, sub.id, { asTrial: true });
  if (months !== 1) {
    await tx.ownerSubscription.update({ where: { id: sub.id }, data: { expiresAt: new Date(now.getTime() + days * DAY) } });
  }
  return sub.id;
}

export interface SettleResult {
  rewarded: number;
  expired: number;
  blocked: number;
  welcomes: number;
  waiting: number;
}

type Reward =
  | { kind: "credit"; userId: string; amount: number; expiresAt: Date }
  | { kind: "months"; userId: string; months: number };

/**
 * Pays out every referral whose friend has finished a first trip, gives
 * welcome credit that was held back by the monthly limit, and expires the
 * rest. Safe to run any number of times.
 */
export async function settleReferrals(now: Date = new Date()): Promise<SettleResult> {
  const settings = await getPlatformSettings();
  const result: SettleResult = { rewarded: 0, expired: 0, blocked: 0, welcomes: 0, waiting: 0 };

  result.expired = (
    await prisma.referral.updateMany({ where: { status: "PENDING", expiresAt: { lte: now } }, data: { status: "EXPIRED" } })
  ).count;

  const pending = await prisma.referral.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
  const monthStart = kigaliMonthStart(now);
  const rewards: Reward[] = [];

  for (const referral of pending) {
    try {
      const outcome = await prisma.$transaction(async (tx) => {
        let current = referral;
        let welcome = false;
        if (current.kind === "RENTER" && !current.welcomeCreditId) {
          const given = await giveWelcome(tx, current, settings, now);
          if (given) {
            current = given.referral;
            welcome = true;
          }
        }

        const referrerNumbers = await numbersOf(tx, current.referrerId);
        const trip = await qualifyingTrip(tx, current, referrerNumbers);
        if (!trip) return { welcome, done: null as null | "blocked" | Reward | "waiting" };
        if ("blocked" in trip) {
          await tx.referral.updateMany({
            where: { id: current.id, status: "PENDING" },
            data: { status: "BLOCKED", blockedReason: trip.blocked },
          });
          return { welcome, done: "blocked" as const };
        }

        const thisMonth = await tx.referral.count({
          where: { referrerId: current.referrerId, status: "REWARDED", rewardedAt: { gte: monthStart } },
        });
        if (thisMonth >= settings.referralMaxPerMonth) return { welcome, done: "waiting" as const };

        const ownerProfile =
          current.kind === "OWNER"
            ? await tx.carOwnerProfile.findUnique({ where: { userId: current.referrerId }, select: { id: true } })
            : null;

        if (ownerProfile && settings.referralOwnerFreeMonths > 0) {
          const months = settings.referralOwnerFreeMonths;
          const subscriptionId = await giveFreeMonths(tx, ownerProfile.id, months, now);
          if (!subscriptionId) return { welcome, done: "waiting" as const };
          await markRewarded(tx, current.id, trip.bookingId, now, { rewardSubscriptionId: subscriptionId, rewardMonths: months });
          return { welcome, done: { kind: "months", userId: current.referrerId, months } as Reward };
        }

        // A renter-kind invite, or an owner invite from someone without an
        // owner account: credit.
        const amount = settings.referralRewardAmount;
        if (amount <= 0) return { welcome, done: "waiting" as const };
        if ((await roomUnderCap(tx, settings, now)) < amount) return { welcome, done: "waiting" as const };
        const credit = await issueCredit(
          tx,
          { userId: current.referrerId, amount, reason: "REFERRAL_REWARD", settings, note: `Referral ${current.id}` },
          now,
        );
        await markRewarded(tx, current.id, trip.bookingId, now, { rewardCreditId: credit.id });
        return { welcome, done: { kind: "credit", userId: current.referrerId, amount, expiresAt: credit.expiresAt } as Reward };
      });

      if (outcome.welcome) result.welcomes++;
      if (outcome.done === "blocked") result.blocked++;
      else if (outcome.done === "waiting") result.waiting++;
      else if (outcome.done) {
        result.rewarded++;
        rewards.push(outcome.done);
      }
    } catch (error) {
      // One bad row must not stop the others. A trip already used by another
      // referral (unique qualifyingBookingId) ends up here too.
      console.error("[referrals] settle failed for", referral.id, error);
    }
  }

  for (const reward of rewards) await notifyReward(reward);
  return result;
}

async function markRewarded(
  tx: Tx,
  id: string,
  bookingId: string,
  now: Date,
  data: { rewardCreditId?: string; rewardSubscriptionId?: string; rewardMonths?: number },
) {
  const set = await tx.referral.updateMany({
    where: { id, status: "PENDING" },
    data: { status: "REWARDED", rewardedAt: now, qualifyingBookingId: bookingId, ...data },
  });
  if (set.count === 0) throw new Error("Referral no longer pending");
}

async function notifyReward(reward: Reward) {
  if (reward.kind === "credit") {
    await createNotification({
      userId: reward.userId,
      type: "REFERRAL_REWARD",
      title: "A friend finished their first trip",
      body: `${formatMoney(reward.amount)} credit for your next booking fee`,
      titleKey: "referralRewardTitle",
      bodyKey: "referralRewardCreditBody",
      params: { amount: formatMoney(reward.amount), date: reward.expiresAt.toISOString() },
      actionUrl: "/dashboard/credit",
    });
  } else {
    await createNotification({
      userId: reward.userId,
      type: "REFERRAL_REWARD",
      title: "An owner you invited finished their first booking",
      body: `${reward.months} free month(s) added to your plan`,
      titleKey: "referralRewardOwnerTitle",
      bodyKey: "referralRewardMonthsBody",
      params: { count: reward.months },
      actionUrl: "/owner/subscription",
    });
  }
}

/** Tells a new renter about their welcome credit. Never throws. */
export async function notifyWelcome(userId: string, amount: number, inviter: string) {
  if (amount <= 0) return;
  await createNotification({
    userId,
    type: "REFERRAL_REWARD",
    title: "Welcome credit",
    body: `${formatMoney(amount)} off your first booking fee`,
    titleKey: "referralWelcomeTitle",
    bodyKey: "referralWelcomeBody",
    params: { amount: formatMoney(amount), name: inviter },
    actionUrl: "/dashboard/credit",
  });
}

/**
 * Signup's hook: records the referral and sends the welcome notice. Never
 * throws, so an invite can never stop an account being created.
 */
export async function joinWithReferral(
  opts: { code: string | null | undefined; refereeId: string; kind: ReferralKind },
): Promise<void> {
  if (!normalizeReferralCode(opts.code)) return;
  try {
    const joined = await recordReferral(opts);
    if (joined && joined.welcome > 0) {
      const inviter = await prisma.user.findUnique({ where: { id: joined.referral.referrerId }, select: { name: true } });
      await notifyWelcome(opts.refereeId, joined.welcome, firstName(inviter?.name));
    }
  } catch (error) {
    console.error("[referrals] join failed", error);
  }
}
