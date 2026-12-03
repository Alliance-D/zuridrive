/**
 * lib/account-erasure.ts — closing an account.
 *
 * "Delete" never removes the row. A user is attached to bookings, payments,
 * commissions and audit entries; deleting them would tear holes in the
 * financial record. Instead the account is suspended and its personal details
 * are overwritten, which is what data deletion requires while keeping the
 * ledger intact — and what the privacy policy promises (section 5).
 *
 * Shared by the User Manager action and by people closing their own account,
 * so both erase the same things and refuse in the same cases.
 */

import { prisma } from "@/lib/db";
import type { BookingStatus } from "@prisma/client";

/** Bookings that must be settled before an account can be closed. */
// Not `as const` — Prisma's `in` filter needs a mutable array.
export const OPEN_BOOKING_STATUSES: BookingStatus[] = [
  "PENDING_PAYMENT",
  "PAYMENT_CONFIRMED",
  "AWAITING_OWNER_CONFIRMATION",
  "CONFIRMED",
  "ACTIVE",
  "DISPUTED",
];

export interface OpenObligations {
  /** Unfinished bookings, as renter or on the person's own cars. */
  openBookings: number;
  /** Payouts requested but not yet paid — money still owed to them. */
  pendingPayouts: number;
}

/**
 * What stands in the way of closing this account. Erasing someone mid-trip,
 * or before they have been paid, would strand money with nobody to contact.
 */
export async function openObligations(userId: string): Promise<OpenObligations> {
  const [asRenter, asOwner, pendingPayouts] = await Promise.all([
    prisma.booking.count({
      where: { clientId: userId, status: { in: OPEN_BOOKING_STATUSES } },
    }),
    prisma.booking.count({
      where: { car: { owner: { userId } }, status: { in: OPEN_BOOKING_STATUSES } },
    }),
    prisma.payout.count({
      where: { owner: { userId }, status: { in: ["PENDING_REQUEST", "APPROVED"] } },
    }),
  ]);
  return { openBookings: asRenter + asOwner, pendingPayouts };
}

/**
 * Overwrite everything that identifies the person, end every session, and
 * take their cars off the site. Check openObligations() first.
 *
 * `by` is whoever closed it — an admin, or the person themselves.
 */
export async function eraseAccount(userId: string, by: string): Promise<void> {
  const now = new Date();
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        name: "Deleted user",
        // phone and email are unique, so phone gets a scoped placeholder.
        phone: `deleted-${now.getTime()}-${userId.slice(0, 6)}`,
        email: null,
        profilePhoto: null,
        passwordHash: null,
        otpCode: null,
        otpExpiresAt: null,
        isSuspended: true,
        suspendedAt: now,
        suspendedById: by,
        sessionsValidFrom: now,
      },
    }),
    // Payout and business details. The payouts already made keep their own
    // copy of where the money went, which the ledger needs.
    prisma.carOwnerProfile.updateMany({
      where: { userId },
      data: {
        momoNumber: null,
        bankName: null,
        bankAccountName: null,
        bankAccountNumber: null,
        registrationNumber: null,
        tin: null,
      },
    }),
    prisma.car.updateMany({
      where: { owner: { userId } },
      data: { isActive: false },
    }),
    // The name and email typed into a guest booking are a copy of the same
    // personal data.
    prisma.booking.updateMany({
      where: { clientId: userId, isGuestBooking: true },
      data: { guestName: null, guestEmail: null },
    }),
  ]);
}
