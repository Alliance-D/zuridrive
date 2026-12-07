/**
 * The booking fee, ZuriDrive credit and owner strikes.
 *
 * How money moves on a booking:
 *
 *   • When the renter sends a request they pay ZuriDrive the booking fee
 *     online. The fee is the commission (the owner's plan rate, on rental +
 *     driver only; never on delivery or the deposit), already stored on the
 *     booking as commissionAmount.
 *   • Everything else (the rest of the rental, delivery and the deposit) is
 *     paid to the owner at pickup. ZuriDrive never holds the deposit.
 *
 * The fee is never refunded in cash. When a trip falls through on the owner's
 * side (declined, cancelled, didn't show), or the renter withdraws before the
 * owner has accepted, the fee becomes credit toward a future booking fee. A
 * renter who cancels after the owner accepted keeps nothing back: at that
 * point both sides have each other's numbers, and the fee is what stops
 * people from arranging the trip privately.
 *
 * Until a payment provider is connected the fee is not charged at all, and
 * the renter simply pays the owner the amount less the fee.
 */

import type { Prisma, CreditReason } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getPlatformSettings } from "@/lib/platform-settings";
import { createNotification } from "@/lib/notifications";
import { sendSms } from "@/lib/sms";
import { formatMoney } from "@/lib/currency";
import { reversePromo } from "@/lib/promo";

type Tx = Prisma.TransactionClient;

/** The fields every calculation here needs. */
export interface FeeFields {
  subtotal: number;
  commissionAmount: number;
  depositAmount: number;
  feeCreditApplied: number;
  /** Promo code discount, paid by ZuriDrive. See lib/promo.ts. */
  promoDiscount?: number;
}

/** What the renter pays ZuriDrive online, after any promo code and credit. */
export function feeDueOnline(b: FeeFields): number {
  return Math.max(0, b.commissionAmount - (b.promoDiscount ?? 0) - b.feeCreditApplied);
}

/**
 * What the renter pays the owner at pickup, deposit excluded: the rental,
 * driver and delivery, less the booking fee.
 *
 * The same whether or not payments are connected. Before they are, the fee is
 * simply not collected, so the renter pays this and nothing else.
 */
export function rentalDueAtPickup(b: FeeFields): number {
  return b.subtotal - b.commissionAmount;
}

/** Everything handed to the owner at pickup, deposit included. */
export function totalDueAtPickup(b: FeeFields): number {
  return rentalDueAtPickup(b) + b.depositAmount;
}

// ─── Credit ──────────────────────────────────────────────────────────────────

/** Credit a renter can spend right now, in one currency. */
export async function availableCredit(
  userId: string,
  currency = "RWF",
  db: Tx | typeof prisma = prisma,
  now = new Date(),
): Promise<number> {
  const agg = await db.renterCredit.aggregate({
    _sum: { remaining: true },
    where: { userId, currency, remaining: { gt: 0 }, expiresAt: { gt: now } },
  });
  return agg._sum.remaining ?? 0;
}

/**
 * Puts the renter's credit toward a booking's fee, oldest-expiring first, so
 * credit that is about to lapse gets used before credit that is not.
 *
 * Returns how much was applied. The caller stores it on the booking.
 */
export async function applyCredit(
  tx: Tx,
  opts: { userId: string; bookingId: string; fee: number; currency: string },
  now = new Date(),
): Promise<number> {
  if (opts.fee <= 0) return 0;

  const credits = await tx.renterCredit.findMany({
    where: {
      userId: opts.userId,
      currency: opts.currency,
      remaining: { gt: 0 },
      expiresAt: { gt: now },
    },
    orderBy: { expiresAt: "asc" },
  });

  let left = opts.fee;
  for (const credit of credits) {
    if (left === 0) break;
    const take = Math.min(credit.remaining, left);
    // Guarded on the balance read above, so two bookings made at once cannot
    // both spend the same credit.
    const claimed = await tx.renterCredit.updateMany({
      where: { id: credit.id, remaining: { gte: take } },
      data: { remaining: { decrement: take } },
    });
    if (claimed.count === 0) continue;
    await tx.creditUse.create({
      data: { creditId: credit.id, bookingId: opts.bookingId, amount: take },
    });
    left -= take;
  }

  return opts.fee - left;
}

/**
 * Gives back credit that was put toward a fee that was never paid, for
 * example when a renter abandons a booking at the payment step. A promo code
 * used on the booking can be used again too.
 */
export async function returnUnusedCredit(
  tx: Tx,
  bookingId: string,
  now = new Date(),
): Promise<number> {
  await reversePromo(tx, bookingId, now);
  const uses = await tx.creditUse.findMany({
    where: { bookingId, reversedAt: null },
  });
  let total = 0;
  for (const use of uses) {
    const claimed = await tx.creditUse.updateMany({
      where: { id: use.id, reversedAt: null },
      data: { reversedAt: now },
    });
    if (claimed.count === 0) continue;
    await tx.renterCredit.update({
      where: { id: use.creditId },
      data: { remaining: { increment: use.amount } },
    });
    total += use.amount;
  }
  return total;
}

/** Fee paid in money on a booking: confirmed payments, net of any refunds. */
async function feePaidInMoney(tx: Tx, bookingId: string): Promise<number> {
  const payments = await tx.payment.findMany({
    where: { bookingId, isVoided: false, status: "CONFIRMED" },
    select: { totalAmount: true, isRefund: true },
  });
  return payments.reduce(
    (s, p) => s + (p.isRefund ? -p.totalAmount : p.totalAmount),
    0,
  );
}

export interface FeeOutcome {
  /** Credit issued to the renter, 0 if none. */
  creditIssued: number;
  creditExpiresAt: Date | null;
  /** Credit put back because the fee was never paid. */
  creditReturned: number;
}

/**
 * Turns a booking's fee into credit for the renter, because the trip is not
 * going ahead and it is not the renter's doing.
 *
 * Covers both what was paid in money and what was paid in earlier credit: the
 * renter gets back the whole fee as fresh credit. If nothing was ever paid
 * (the booking was still waiting for payment), any credit that was set aside
 * goes back as it was and no new credit is issued.
 *
 * Safe to call twice: a booking can only ever be the source of one credit.
 */
export async function feeToCredit(
  tx: Tx,
  booking: { id: string; clientId: string; currency: string; feeCreditApplied: number },
  reason: CreditReason,
  opts: { creditExpiryDays: number; note?: string; issuedById?: string },
  now = new Date(),
): Promise<FeeOutcome> {
  const paid = await feePaidInMoney(tx, booking.id);

  if (paid <= 0) {
    const creditReturned = await returnUnusedCredit(tx, booking.id, now);
    return { creditIssued: 0, creditExpiresAt: null, creditReturned };
  }

  // The promo code can be used again. Its discount never becomes credit:
  // the renter gets back what they paid, in money or in earlier credit.
  await reversePromo(tx, booking.id, now);

  const existing = await tx.renterCredit.findUnique({
    where: { sourceBookingId: booking.id },
  });
  if (existing) {
    return { creditIssued: 0, creditExpiresAt: null, creditReturned: 0 };
  }

  const amount = paid + booking.feeCreditApplied;
  const expiresAt = new Date(now.getTime() + opts.creditExpiryDays * 864e5);
  await tx.renterCredit.create({
    data: {
      userId: booking.clientId,
      amount,
      remaining: amount,
      currency: booking.currency,
      reason,
      sourceBookingId: booking.id,
      note: opts.note,
      issuedById: opts.issuedById,
      expiresAt,
    },
  });
  return { creditIssued: amount, creditExpiresAt: expiresAt, creditReturned: 0 };
}

/**
 * Tells the renter they have new credit. Outside the transaction, and never
 * allowed to fail it: the credit exists whether or not the SMS goes out.
 */
export async function notifyCreditIssued(
  user: { id: string; phone: string | null },
  outcome: FeeOutcome,
  bookingReference: string,
): Promise<void> {
  if (outcome.creditIssued <= 0 || !outcome.creditExpiresAt) return;
  try {
    await createNotification({
      userId: user.id,
      type: "BOOKING_CANCELLED",
      title: "You have ZuriDrive credit",
      body: `${formatMoney(outcome.creditIssued)} from booking ${bookingReference}`,
      titleKey: "creditIssuedTitle",
      bodyKey: "creditIssuedBody",
      params: {
        amount: formatMoney(outcome.creditIssued),
        reference: bookingReference,
        date: outcome.creditExpiresAt.toISOString(),
      },
      actionUrl: "/dashboard/credit",
    });
    if (user.phone) {
      await sendSms({
        to: user.phone,
        userId: user.id,
        messageKey: "creditIssued",
        params: {
          amount: formatMoney(outcome.creditIssued),
          reference: bookingReference,
          date: outcome.creditExpiresAt,
        },
      });
    }
  } catch (error) {
    console.error("[fee] credit notification failed", error);
  }
}

// ─── Owner strikes ───────────────────────────────────────────────────────────

/**
 * Records a strike against an owner who cancelled a trip they had accepted,
 * and suspends them once they pass the limit.
 *
 * Suspension blocks sign-in and takes their live cars out of search; an
 * admin who reinstates the owner approves the cars again.
 *
 * Returns the owner's active strike count and whether this suspended them.
 */
export async function recordOwnerStrike(
  tx: Tx,
  opts: { ownerId: string; bookingId: string; reason: string },
  now = new Date(),
): Promise<{ strikes: number; suspended: boolean }> {
  const existing = await tx.ownerStrike.findUnique({
    where: { bookingId: opts.bookingId },
  });
  if (!existing) {
    await tx.ownerStrike.create({
      data: { ownerId: opts.ownerId, bookingId: opts.bookingId, reason: opts.reason },
    });
  }

  const strikes = await tx.ownerStrike.count({
    where: { ownerId: opts.ownerId, excusedAt: null },
  });
  const { ownerStrikeLimit } = await getPlatformSettings();
  if (strikes <= ownerStrikeLimit) return { strikes, suspended: false };

  const owner = await tx.carOwnerProfile.findUnique({
    where: { id: opts.ownerId },
    select: { userId: true, user: { select: { isSuspended: true } } },
  });
  if (!owner || owner.user.isSuspended) return { strikes, suspended: false };

  await tx.user.update({
    where: { id: owner.userId },
    data: { isSuspended: true, suspendedAt: now },
  });
  await tx.car.updateMany({
    where: { ownerId: opts.ownerId, status: "LIVE" },
    data: { status: "SUSPENDED" },
  });
  return { strikes, suspended: true };
}

/** Tells an owner they have a strike, and whether it suspended them. */
export async function notifyOwnerStrike(
  ownerUserId: string,
  result: { strikes: number; suspended: boolean },
  bookingReference: string,
): Promise<void> {
  try {
    const { ownerStrikeLimit } = await getPlatformSettings();
    await createNotification({
      userId: ownerUserId,
      type: "BOOKING_CANCELLED",
      title: result.suspended ? "Your account is suspended" : "You have a strike",
      body: `${bookingReference}: ${result.strikes} of ${ownerStrikeLimit}`,
      titleKey: result.suspended ? "strikeSuspendedTitle" : "strikeTitle",
      bodyKey: result.suspended ? "strikeSuspendedBody" : "strikeBody",
      params: {
        reference: bookingReference,
        count: result.strikes,
        limit: ownerStrikeLimit,
      },
      actionUrl: "/owner/earnings",
    });
  } catch (error) {
    console.error("[fee] strike notification failed", error);
  }
}

/** Active (not excused) strikes for an owner. */
export function activeStrikeCount(ownerId: string): Promise<number> {
  return prisma.ownerStrike.count({ where: { ownerId, excusedAt: null } });
}
