/**
 * app/api/cron/activate-trips/route.ts
 *
 * GET /api/cron/activate-trips
 * Runs every hour via Vercel Cron.
 *
 * Moves CONFIRMED bookings to ACTIVE when the start date arrives and both
 * parties have taken their pre-trip photos (spec §8.1). Sends trip-starting
 * SMS to both parties.
 * Also sends "trip starts tomorrow" reminder the day before.
 *
 * ── Why the photo gate has a limit ───────────────────────────────────────────
 *
 * The photos are the evidence a deposit dispute is decided on, so a trip waits
 * for them and whoever has not uploaded is reminded in-app. It does not wait
 * forever: returning the car, completing the trip and paying the owner all
 * hang off ACTIVE, and a handover that happened without the app must not
 * strand the booking. Once the pickup day is over the trip starts regardless —
 * without the photos, which is the renter's and owner's loss of evidence, not
 * a reason to hold the owner's money.
 *
 * Bookings store a pickup DATE, not a time: startDate is midnight at the
 * start of that day. The wait used to be 6 hours from startDate, so it ran
 * out at 06:00 on the pickup day — before almost any handover — and the gate
 * never really held a trip. It now lasts the whole pickup day.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { sendSms } from '@/lib/sms'
import { createNotification } from '@/lib/notifications'
import { NotificationType } from '@prisma/client'

const CRON_SECRET = process.env.CRON_SECRET!

/**
 * How long after startDate (midnight, start of the pickup day) a trip waits
 * for pre-trip photos: to the end of the pickup day.
 */
const PHOTO_GRACE_HOURS = 24

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const now = new Date()
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  tomorrow.setHours(0, 0, 0, 0)
  const dayAfterTomorrow = new Date(tomorrow)
  dayAfterTomorrow.setDate(dayAfterTomorrow.getDate() + 1)

  let activated = 0
  let remindersSent = 0
  let waitingForPhotos = 0
  const graceCutoff = new Date(now.getTime() - PHOTO_GRACE_HOURS * 60 * 60 * 1000)

  // ── 1. Activate trips whose start date has arrived ───────────────────────
  const toActivate = await db.booking.findMany({
    where: {
      status: 'CONFIRMED',
      startDate: { lte: now },
    },
    include: {
      client: { select: { id: true, phone: true, name: true } },
      car: {
        include: {
          owner: { include: { user: { select: { id: true, phone: true } } } },
        },
      },
      conditionPhotos: {
        where: { isPreTrip: true, isDeleted: false },
        select: { uploadedById: true },
      },
    },
  })

  for (const booking of toActivate) {
    const ownerUserId = booking.car.owner.user.id
    const uploaders = new Set(booking.conditionPhotos.map((p) => p.uploadedById))
    const missing = [booking.client.id, ownerUserId].filter((id) => !uploaders.has(id))

    if (missing.length > 0 && booking.startDate > graceCutoff) {
      // One reminder per person per trip — the cron runs hourly.
      for (const userId of missing) {
        const alreadyReminded = await db.notification.findFirst({
          where: {
            userId,
            type: NotificationType.PRE_TRIP_PHOTO_REMINDER,
            metadata: { path: ['bookingId'], equals: booking.id },
          },
          select: { id: true },
        })
        if (alreadyReminded) continue

        await createNotification({
          userId,
          type: NotificationType.PRE_TRIP_PHOTO_REMINDER,
          title: 'Take your pre-trip photos',
          body: `${booking.reference}: the trip starts once both of you have photographed the car.`,
          titleKey: 'preTripPhotosTitle',
          bodyKey: 'preTripPhotosBody',
          params: { reference: booking.reference },
          actionUrl:
            userId === ownerUserId
              ? `/owner/bookings/${booking.id}`
              : `/dashboard/bookings/${booking.id}`,
          metadata: { bookingId: booking.id },
        })
      }
      waitingForPhotos++
      continue
    }

    await db.booking.update({
      where: { id: booking.id },
      data: { status: 'ACTIVE', tripStartedAt: now },
    })

    const carName = `${booking.car.make} ${booking.car.model}`

    if (booking.client.phone) {
      await sendSms({
        to: booking.client.phone,
        messageKey: 'tripActiveClient',
        params: { car: carName, reference: booking.reference },
      })
    }

    if (booking.car.owner.user.phone) {
      await sendSms({
        to: booking.car.owner.user.phone,
        messageKey: 'tripActiveOwner',
        params: { reference: booking.reference, car: carName },
      })
    }

    activated++
  }

  // ── 2. Send "trip starts tomorrow" reminders ─────────────────────────────
  const tomorrowTrips = await db.booking.findMany({
    where: {
      status: 'CONFIRMED',
      startDate: { gte: tomorrow, lt: dayAfterTomorrow },
      reminderSmsSentAt: null,
    },
    include: {
      client: { select: { phone: true, name: true } },
      car: {
        include: {
          owner: { include: { user: { select: { phone: true } } } },
        },
      },
      location: {
        include: { platformLocation: true, ownerLocation: true },
      },
    },
  })

  for (const booking of tomorrowTrips) {
    const carName = `${booking.car.make} ${booking.car.model}`
    const pickup =
      booking.location?.platformLocation?.name ??
      booking.location?.ownerLocation?.name ??
      booking.location?.customDescription ??
      'your agreed location'

    if (booking.client.phone) {
      await sendSms({
        to: booking.client.phone,
        messageKey: 'tripTomorrowClient',
        params: { car: carName, pickup, reference: booking.reference },
      })
    }

    if (booking.car.owner.user.phone) {
      await sendSms({
        to: booking.car.owner.user.phone,
        messageKey: 'tripTomorrowOwner',
        params: {
          car: carName,
          reference: booking.reference,
          client: booking.client.name ?? '',
        },
      })
    }

    await db.booking.update({
      where: { id: booking.id },
      data: { reminderSmsSentAt: now },
    })

    remindersSent++
  }

  console.log(
    `[cron/activate-trips] Activated: ${activated}, Waiting for photos: ${waitingForPhotos}, Reminders: ${remindersSent}`,
  )

  return NextResponse.json({
    ok: true,
    activated,
    waitingForPhotos,
    remindersSent,
    timestamp: now.toISOString(),
  })
}
