/**
 * app/api/bookings/[id]/cancel/route.ts
 *
 * POST /api/bookings/[id]/cancel — the client or the owner cancels a booking.
 *
 * Who can cancel, and until when:
 *   Client — any time before the trip starts (up to CONFIRMED)
 *   Owner  — same window; rejecting an unconfirmed request goes through
 *            /confirm instead, which is the normal path
 *   Neither once the trip is ACTIVE — at that point the car has been handed
 *   over, so it's a return or a dispute, not a cancellation.
 *
 * The booking fee (lib/booking/fee.ts) is never refunded in cash:
 *
 *   Fee not paid yet        → any credit set aside for it is given back.
 *   Renter, before the
 *   owner accepted          → the fee becomes credit.
 *   Renter, after the owner
 *   accepted                → the fee is kept. Both sides have each other's
 *                             numbers by then.
 *   Owner                   → the fee becomes credit, and an owner who had
 *                             accepted gets a strike.
 *
 * Nothing else was ever collected: the rest of the rental and the deposit are
 * paid to the owner at pickup.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { sendSms } from '@/lib/sms'
import { createNotification } from '@/lib/notifications'
import { getPlatformSettings } from '@/lib/platform-settings'
import { NotificationType, type BookingStatus } from '@prisma/client'
import {
  feeToCredit,
  notifyCreditIssued,
  notifyOwnerStrike,
  recordOwnerStrike,
  returnUnusedCredit,
} from '@/lib/booking/fee'
import { z } from 'zod'

const CancelSchema = z.object({
  reason: z.string().min(5).max(500),
})

/** Statuses a booking can still be cancelled from. */
const CANCELLABLE: BookingStatus[] = [
  'PENDING_PAYMENT',
  'PAYMENT_CONFIRMED',
  'AWAITING_OWNER_CONFIRMATION',
  'CONFIRMED',
]

/** Thrown when a concurrent request cancelled this booking first. */
class AlreadyCancelledError extends Error {
  constructor() {
    super('ALREADY_CANCELLED')
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Please sign in to continue.' },
        { status: 401 },
      )
    }

    const parsed = CancelSchema.safeParse(await req.json())
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Please tell us why you’re cancelling (at least 5 characters).' },
        { status: 400 },
      )
    }

    const booking = await prisma.booking.findUnique({
      where: { id: params.id },
      include: {
        client: { select: { id: true, name: true, phone: true } },
        car: {
          select: {
            ownerId: true,
            make: true,
            model: true,
            owner: {
              select: { user: { select: { id: true, name: true, phone: true } } },
            },
          },
        },
      },
    })

    if (!booking) {
      return NextResponse.json({ error: 'Booking not found.' }, { status: 404 })
    }

    const ownerUser = booking.car.owner.user
    const isClient = booking.clientId === session.user.id
    const isOwner = ownerUser.id === session.user.id

    if (!isClient && !isOwner) {
      return NextResponse.json(
        { error: 'You don’t have permission to cancel this booking.' },
        { status: 403 },
      )
    }

    if (!CANCELLABLE.includes(booking.status)) {
      const message =
        booking.status === 'ACTIVE'
          ? 'This trip has already started. Use "Report a problem" on the booking if something has gone wrong.'
          : `This booking is ${booking.status.toLowerCase().replace(/_/g, ' ')} and can no longer be cancelled.`
      return NextResponse.json({ error: message }, { status: 409 })
    }

    const carName = `${booking.car.make} ${booking.car.model}`
    const now = new Date()
    const wasAccepted = booking.status === 'CONFIRMED'
    const { creditExpiryDays } = await getPlatformSettings()

    const result = await prisma.$transaction(async (tx) => {
      // Claim the cancellation rather than assume it. The status check above
      // runs before this transaction opens, so two requests arriving together
      // — a double-tap, a retried request — would both pass it. Matching on
      // the status as well as the id means only one can win.
      const claimed = await tx.booking.updateMany({
        where: { id: booking.id, status: booking.status },
        data: {
          status: 'CANCELLED',
          cancelledAt: now,
          cancelledById: session.user.id,
          cancellationReason: parsed.data.reason,
        },
      })

      if (claimed.count === 0) {
        throw new AlreadyCancelledError()
      }

      // A fee that was never paid: void the waiting payment so it can never
      // be confirmed later, and give back any credit set aside for it.
      if (booking.status === 'PENDING_PAYMENT') {
        await tx.payment.updateMany({
          where: { bookingId: booking.id, status: 'PENDING', isVoided: false },
          data: {
            isVoided: true,
            voidedAt: now,
            voidedById: session.user.id,
            voidReason: `Cancelled before the booking fee was paid: ${parsed.data.reason}`,
          },
        })
        const creditReturned = await returnUnusedCredit(tx, booking.id, now)
        return { creditIssued: 0, creditExpiresAt: null, creditReturned, feeKept: 0, strike: null }
      }

      // The renter withdrew after the owner accepted: the fee stands.
      if (isClient && wasAccepted) {
        return {
          creditIssued: 0,
          creditExpiresAt: null,
          creditReturned: 0,
          feeKept: booking.commissionAmount,
          strike: null,
        }
      }

      const outcome = await feeToCredit(
        tx,
        booking,
        isClient ? 'RENTER_CANCELLED_EARLY' : 'OWNER_CANCELLED',
        { creditExpiryDays },
        now,
      )

      // An owner who goes back on a trip they accepted gets a strike. An
      // admin can excuse it if the reason was genuine.
      const strike =
        isOwner && wasAccepted
          ? await recordOwnerStrike(
              tx,
              { ownerId: booking.car.ownerId, bookingId: booking.id, reason: parsed.data.reason },
              now,
            )
          : null

      return { ...outcome, feeKept: 0, strike }
    })

    // ── Tell the other party ──────────────────────────────────────────────

    if (isClient) {
      if (ownerUser.phone) {
        await sendSms({
          to: ownerUser.phone,
          type: NotificationType.BOOKING_CANCELLED,
          userId: ownerUser.id,
          messageKey: 'cancelledByClientToOwner',
          params: {
            client: booking.client.name ?? 'The client',
            reference: booking.reference,
            car: carName,
            reason: parsed.data.reason,
          },
        })
      }
      await createNotification({
        userId: ownerUser.id,
        type: 'BOOKING_CANCELLED',
        title: 'Booking cancelled by the client',
        body: `${booking.reference} — ${parsed.data.reason}`,
        titleKey: 'cancelledByClientTitle',
        bodyKey: 'cancelledWithReasonBody',
        params: {
          reference: booking.reference,
          reason: parsed.data.reason,
        },
        actionUrl: `/owner/bookings/${booking.id}`,
      })
    } else {
      if (booking.client.phone) {
        await sendSms({
          to: booking.client.phone,
          type: NotificationType.BOOKING_CANCELLED,
          userId: booking.client.id,
          messageKey: 'cancelledByOwnerToClient',
          params: {
            reference: booking.reference,
            car: carName,
            reason: parsed.data.reason,
          },
        })
      }
      await createNotification({
        userId: booking.client.id,
        type: 'BOOKING_CANCELLED',
        title: 'Booking cancelled by the owner',
        body: `${booking.reference} — ${parsed.data.reason}`,
        titleKey: 'cancelledByOwnerTitle',
        bodyKey: 'cancelledWithReasonBody',
        params: {
          reference: booking.reference,
          reason: parsed.data.reason,
        },
        actionUrl: `/dashboard/bookings/${booking.id}`,
      })
    }

    await notifyCreditIssued(booking.client, result, booking.reference)
    if (result.strike) {
      await notifyOwnerStrike(ownerUser.id, result.strike, booking.reference)
    }

    return NextResponse.json({
      success: true,
      status: 'CANCELLED',
      creditIssued: result.creditIssued,
      creditExpiresAt: result.creditExpiresAt,
      creditReturned: result.creditReturned,
      feeKept: result.feeKept,
      ownerStrikes: result.strike?.strikes ?? null,
      ownerSuspended: result.strike?.suspended ?? false,
    })
  } catch (error) {
    if (error instanceof AlreadyCancelledError) {
      return NextResponse.json(
        { error: 'This booking has already been cancelled.' },
        { status: 409 },
      )
    }

    console.error('[POST /api/bookings/[id]/cancel]', error)
    return NextResponse.json(
      { error: 'We couldn’t cancel this booking. Please try again.' },
      { status: 500 },
    )
  }
}
