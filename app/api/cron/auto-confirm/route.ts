/**
 * app/api/cron/auto-confirm/route.ts
 *
 * GET /api/cron/auto-confirm
 * Called by Vercel Cron every 15 minutes.
 *
 * Expires requests the owner has not answered in time (the admin setting
 * "Owner confirmation (hours)", 5 by default). They used to
 * confirm themselves after 2 hours, which meant a request nobody looked at
 * still became a booking, and a flood of fake requests blocked a car's
 * calendar and then turned into confirmed trips. An unanswered request is now
 * treated like a declined one: the dates free up and any fee paid becomes
 * credit. The path keeps its old name because the scheduler calls it.
 *
 * Also handles: auto-complete trips that are past end date.
 *
 * Secured with CRON_SECRET header — never callable by users.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { sendSms } from '@/lib/sms'
import { setRetentionOnCompletion } from '@/lib/photos/retention'
import { feeToCredit, notifyCreditIssued } from '@/lib/booking/fee'
import { getPlatformSettings } from '@/lib/platform-settings'
import { hoursToMs } from '@/lib/booking/request-expiry'
import { refreshOwnerResponseTimeQuietly } from '@/lib/owner-response-time'

const CRON_SECRET = process.env.CRON_SECRET!

export async function GET(req: NextRequest) {
  // Verify cron secret
  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const now = new Date()
  const { creditExpiryDays, ownerConfirmWindowHours: hours } = await getPlatformSettings()
  const expiryCutoff = new Date(now.getTime() - hoursToMs(hours))

  let expired = 0
  let autoCompleted = 0

  // ── 1. Expire requests the owner never answered ──────────────────────────
  // The clock starts when the request reached the owner: when its fee was
  // paid, or, with no fee collected, when it was made.
  const staleRequests = await db.booking.findMany({
    where: {
      status: 'AWAITING_OWNER_CONFIRMATION',
      OR: [
        { paymentConfirmedAt: { lte: expiryCutoff } },
        { paymentConfirmedAt: null, createdAt: { lte: expiryCutoff } },
      ],
    },
    include: {
      car: {
        include: {
          owner: { include: { user: { select: { phone: true, name: true } } } },
        },
      },
      client: { select: { id: true, phone: true, name: true, locale: true } },
    },
  })

  for (const booking of staleRequests) {
    // Claimed with the status in the condition, so an owner accepting at the
    // same moment wins and this run leaves the booking alone.
    const outcome = await db.$transaction(async (tx) => {
      const claimed = await tx.booking.updateMany({
        where: { id: booking.id, status: 'AWAITING_OWNER_CONFIRMATION' },
        data: {
          status: 'CANCELLED',
          cancelledAt: now,
          requestExpiredAt: now,
          cancellationReason: `The owner did not answer within ${hours} hours.`,
        },
      })
      if (claimed.count === 0) return null
      return feeToCredit(tx, booking, 'OWNER_DECLINED', {
        creditExpiryDays,
        note: 'Request expired without an answer from the owner.',
      })
    })
    if (!outcome) continue
    // A lapsed request counts as the slowest possible answer.
    await refreshOwnerResponseTimeQuietly(booking.car.ownerId)

    const carName = `${booking.car.make} ${booking.car.model}`

    if (booking.client.phone) {
      await sendSms({
        to: booking.client.phone,
        messageKey: 'bookingExpiredClient',
        params: {
          client: booking.client.name ?? 'there',
          reference: booking.reference,
          car: carName,
        },
      })
    }

    if (booking.car.owner.user.phone) {
      await sendSms({
        to: booking.car.owner.user.phone,
        messageKey: 'bookingExpiredOwner',
        params: { reference: booking.reference, car: carName, hours },
      })
    }

    await notifyCreditIssued(booking.client, outcome, booking.reference)

    expired++
  }

  // ── 2. Auto-complete trips past their end date ───────────────────────────
  // (Only if return hasn't been confirmed by either party yet)
  const overdueTrips = await db.booking.findMany({
    where: {
      status: 'ACTIVE',
      endDate: { lte: now },
    },
    include: {
      deposit: true,
      client: { select: { phone: true, name: true } },
      car: {
        include: {
          owner: { include: { user: { select: { phone: true } } } },
        },
      },
    },
  })

  for (const booking of overdueTrips) {
    await db.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id: booking.id },
        data: { status: 'COMPLETED', tripEndedAt: now, autoCompletedAt: now },
      })

      // Auto-release deposit
      if (booking.deposit && booking.deposit.status === 'HELD') {
        await tx.deposit.update({
          where: { id: booking.deposit.id },
          data: {
            status: 'RELEASED',
            releasedAt: now,
            releaseTriggeredBy: 'AUTO_48H',
            clientRefundAmount: booking.deposit.amount,
            ownerAwardAmount: 0,
          },
        })

        await tx.depositMovement.create({
          data: {
            depositId: booking.deposit.id,
            fromStatus: booking.deposit.status,
            toStatus: 'RELEASED',
            amount: booking.deposit.amount,
            reason: 'Trip end date passed — deposit auto-released.',
            actorId: 'SYSTEM',
          },
        })
      }
    })

    await setRetentionOnCompletion(booking.id)

    autoCompleted++
  }

  console.log(`[cron/auto-confirm] Expired: ${expired}, Completed: ${autoCompleted}`)

  return NextResponse.json({
    ok: true,
    expired,
    autoCompleted,
    timestamp: now.toISOString(),
  })
}
