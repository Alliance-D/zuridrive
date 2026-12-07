// =============================================================================
// ZuriDrive — Promo codes
//
// A promo code takes money off the booking fee: the part the renter pays
// ZuriDrive online. ZuriDrive pays for the discount, so the owner receives the
// same and the amount due at pickup does not change.
//
// Order on a booking: the code first, then any credit on what is left, then
// money. A code is checked twice: when the renter types it (checkPromoCode,
// to show the discount) and again inside the booking transaction
// (redeemPromoCode), which is the check that counts.
//
// When a booking falls through before or without the renter's fault, the use
// is reversed and the code can be used again (reversePromo, called from the
// credit helpers in lib/booking/fee.ts). It never turns into credit.
//
// Every discount counts toward PlatformSetting.promoMonthlyCap, a limit on
// what codes and referral credit (lib/referrals.ts) may give in one Kigali
// calendar month.
// =============================================================================

import type { Prisma, PromoCode } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getPlatformSettings } from "@/lib/platform-settings";
import { TIME_ZONE } from "@/lib/booking/weekdays";

type Db = Prisma.TransactionClient | typeof prisma;

/** Upper case, letters and digits only: "summer-26 " becomes "SUMMER26". */
export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** What a code takes off a fee. Never more than the fee, never negative. */
export function discountFor(
  code: Pick<PromoCode, "discountType" | "discountValue" | "maxDiscount">,
  fee: number,
): number {
  if (fee <= 0) return 0;
  const raw =
    code.discountType === "PERCENT"
      ? Math.floor((fee * Math.min(100, Math.max(0, code.discountValue))) / 100)
      : Math.max(0, code.discountValue);
  const capped = code.maxDiscount != null ? Math.min(raw, code.maxDiscount) : raw;
  return Math.min(capped, fee);
}

/** The first moment of the Kigali calendar month that `now` falls in. */
export function kigaliMonthStart(now: Date = new Date()): Date {
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit" })
    .format(now)
    .split("-")
    .map(Number);
  // Kigali is UTC+2 all year, with no daylight saving.
  return new Date(Date.UTC(y, m - 1, 1) - 2 * 3600_000);
}

/**
 * What codes and referral credit have given so far this Kigali month: the
 * total the monthly limit (PlatformSetting.promoMonthlyCap) is checked
 * against. Referral credit counts when it is issued, not when it is spent,
 * so the limit can never be passed later by credit already handed out.
 */
export async function promoSpentThisMonth(db: Db = prisma, now: Date = new Date()): Promise<number> {
  const since = kigaliMonthStart(now);
  const [codes, referrals] = await Promise.all([
    db.promoRedemption.aggregate({
      _sum: { amount: true },
      where: { reversedAt: null, createdAt: { gte: since } },
    }),
    db.renterCredit.aggregate({
      _sum: { amount: true },
      where: { reason: { in: ["REFERRAL_WELCOME", "REFERRAL_REWARD"] }, createdAt: { gte: since } },
    }),
  ]);
  return (codes._sum.amount ?? 0) + (referrals._sum.amount ?? 0);
}

export type PromoRefusal =
  | "unknown" // No such code, or switched off
  | "notStarted"
  | "expired"
  | "usedUp" // maxUses reached
  | "alreadyUsed" // perUserLimit reached for this person
  | "firstBookingOnly"
  | "currency" // The car is priced in another currency
  | "budget" // The monthly limit would be passed
  | "noFee"; // Nothing to take money off

export type PromoCheck =
  | { ok: true; code: PromoCode; discount: number }
  | { ok: false; reason: PromoRefusal };

/**
 * Can this code be used on a fee of this size? `userId` is null for a visitor
 * who isn't signed in yet: the per-person rules are then checked when the
 * booking is made.
 */
export async function checkPromoCode(
  opts: { code: string; userId: string | null; fee: number; currency: string },
  db: Db = prisma,
  now: Date = new Date(),
): Promise<PromoCheck> {
  const normalized = normalizeCode(opts.code);
  if (!normalized) return { ok: false, reason: "unknown" };

  const code = await db.promoCode.findUnique({ where: { code: normalized } });
  if (!code || !code.isActive) return { ok: false, reason: "unknown" };
  if (code.startsAt > now) return { ok: false, reason: "notStarted" };
  if (code.endsAt && code.endsAt <= now) return { ok: false, reason: "expired" };
  if (code.maxUses != null && code.usedCount >= code.maxUses) return { ok: false, reason: "usedUp" };
  if (code.currency !== opts.currency) return { ok: false, reason: "currency" };

  const discount = discountFor(code, opts.fee);
  if (discount <= 0) return { ok: false, reason: "noFee" };

  if (opts.userId) {
    const used = await db.promoRedemption.count({
      where: { promoCodeId: code.id, userId: opts.userId, reversedAt: null },
    });
    if (used >= code.perUserLimit) return { ok: false, reason: "alreadyUsed" };

    if (code.firstBookingOnly) {
      // Only trips an owner accepted count, not requests that fell through.
      const earlier = await db.booking.count({
        where: {
          clientId: opts.userId,
          status: { in: ["CONFIRMED", "ACTIVE", "COMPLETED", "DISPUTED"] },
        },
      });
      if (earlier > 0) return { ok: false, reason: "firstBookingOnly" };
    }
  }

  const { promoMonthlyCap } = await getPlatformSettings();
  if (promoMonthlyCap != null) {
    const spent = await promoSpentThisMonth(db, now);
    if (spent + discount > promoMonthlyCap) return { ok: false, reason: "budget" };
  }

  return { ok: true, code, discount };
}

/** A code that can no longer be used. The message is shown to the renter. */
export class PromoRefusedError extends Error {
  constructor(public reason: PromoRefusal) {
    super(`Promo code refused: ${reason}`);
  }
}

/**
 * Uses a code on a booking, inside the booking transaction. Checks it again,
 * claims one use (guarded, so two bookings at once cannot pass maxUses) and
 * records the redemption. Returns the discount. Throws PromoRefusedError.
 */
export async function redeemPromoCode(
  tx: Prisma.TransactionClient,
  opts: { code: string; userId: string; bookingId: string; fee: number; currency: string },
  now: Date = new Date(),
): Promise<{ discount: number; code: string }> {
  const check = await checkPromoCode(opts, tx, now);
  if (!check.ok) throw new PromoRefusedError(check.reason);

  const claimed = await tx.promoCode.updateMany({
    where: {
      id: check.code.id,
      ...(check.code.maxUses != null ? { usedCount: { lt: check.code.maxUses } } : {}),
    },
    data: { usedCount: { increment: 1 } },
  });
  if (claimed.count === 0) throw new PromoRefusedError("usedUp");

  await tx.promoRedemption.create({
    data: {
      promoCodeId: check.code.id,
      userId: opts.userId,
      bookingId: opts.bookingId,
      amount: check.discount,
      currency: opts.currency,
    },
  });
  return { discount: check.discount, code: check.code.code };
}

/**
 * Gives a code use back, because the booking it was used on fell through
 * before or without the renter's fault. Safe to call twice, and on bookings
 * without a code.
 */
export async function reversePromo(
  tx: Prisma.TransactionClient,
  bookingId: string,
  now: Date = new Date(),
): Promise<number> {
  const redemption = await tx.promoRedemption.findUnique({ where: { bookingId } });
  if (!redemption || redemption.reversedAt) return 0;
  const claimed = await tx.promoRedemption.updateMany({
    where: { id: redemption.id, reversedAt: null },
    data: { reversedAt: now },
  });
  if (claimed.count === 0) return 0;
  await tx.promoCode.update({
    where: { id: redemption.promoCodeId },
    data: { usedCount: { decrement: 1 } },
  });
  return redemption.amount;
}

/** "10%, up to RWF 5,000" or "RWF 2,000", for lists and the audit log. */
export function describeDiscount(
  code: Pick<PromoCode, "discountType" | "discountValue" | "maxDiscount" | "currency">,
): string {
  const money = (n: number) => `${code.currency} ${n.toLocaleString("en-US")}`;
  if (code.discountType === "PERCENT") {
    return code.maxDiscount != null ? `${code.discountValue}%, up to ${money(code.maxDiscount)}` : `${code.discountValue}%`;
  }
  return money(code.discountValue);
}
