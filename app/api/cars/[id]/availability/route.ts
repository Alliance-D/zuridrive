/**
 * app/api/cars/[id]/availability/route.ts
 *
 * GET   — public. The upcoming days the car can't be rented (owner blocks and
 *         bookings, without saying which), its open weekdays, notice and
 *         shortest trip, for the renter's calendar.
 * PATCH — owner. The car's open weekdays, shortest trip and notice needed.
 * POST  — owner. Block or unblock one Kigali calendar day.
 *
 * Blocks are stored one per day (00:00–23:59 Kigali), which is what the
 * owner's calendar toggles. A day with a booking on it can't be blocked: the
 * renter already has it, and cancelling is a separate, deliberate step.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { getUnavailableDays, OCCUPYING_BOOKING_STATUSES } from '@/lib/booking/availability'
import { dayStart, dayEnd, dayKey } from '@/lib/booking/weekdays'
import { requireModuleAccess } from '@/lib/api-guard'
import { NOTICE_OPTIONS } from '@/lib/booking/notice'

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const [unavailable, car] = await Promise.all([
      getUnavailableDays(params.id),
      db.car.findUnique({
        where: { id: params.id },
        select: { availableWeekdays: true, minNoticeHours: true, minBookingDays: true },
      }),
    ])
    // Open weekdays as a bitmask (bit 0 = Sunday), so the calendar can grey
    // out the days the owner never rents.
    return NextResponse.json({
      unavailable,
      availableWeekdays: car?.availableWeekdays ?? 127,
      minNoticeHours: car?.minNoticeHours ?? 0,
      minBookingDays: car?.minBookingDays ?? 1,
    })
  } catch {
    return NextResponse.json({ error: 'Could not load availability.' }, { status: 500 })
  }
}

/** The signed-in user may manage this car's calendar: its owner, or fleet staff. */
async function authorise(carId: string): Promise<NextResponse | null> {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401 })
  }
  const car = await db.car.findUnique({
    where: { id: carId },
    select: { owner: { select: { userId: true } } },
  })
  if (!car) return NextResponse.json({ error: 'Car not found.' }, { status: 404 })
  if (car.owner.userId === session.user.id) return null
  if (await requireModuleAccess(session.user.id, 'FLEET_MANAGER')) return null
  return NextResponse.json({ error: "You can't change this car's calendar." }, { status: 403 })
}

const SettingsSchema = z
  .object({
    availableWeekdays: z.number().int().min(1, 'Choose at least one day of the week.').max(127),
    minBookingDays: z.number().int().min(1).max(90),
    minNoticeHours: z
      .number()
      .int()
      .refine((h) => (NOTICE_OPTIONS as readonly number[]).includes(h), 'Choose one of the notice options.'),
  })
  .partial()

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const denied = await authorise(params.id)
    if (denied) return denied

    const parsed = SettingsSchema.safeParse(await req.json().catch(() => ({})))
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Those settings are not valid.' },
        { status: 400 },
      )
    }
    const car = await db.car.update({
      where: { id: params.id },
      data: parsed.data,
      select: { availableWeekdays: true, minBookingDays: true, minNoticeHours: true },
    })
    return NextResponse.json({ success: true, car })
  } catch (error) {
    console.error('[PATCH /api/cars/[id]/availability]', error)
    return NextResponse.json({ error: 'We couldn’t save that. Please try again.' }, { status: 500 })
  }
}

const DaySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  blocked: z.boolean(),
})

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const denied = await authorise(params.id)
    if (denied) return denied

    const parsed = DaySchema.safeParse(await req.json().catch(() => ({})))
    if (!parsed.success) {
      return NextResponse.json({ error: 'Choose a day.' }, { status: 400 })
    }
    const { day, blocked } = parsed.data
    if (day < dayKey(new Date())) {
      return NextResponse.json({ error: 'Past days can’t be changed.' }, { status: 400 })
    }

    const start = dayStart(day)
    const end = dayEnd(day)

    if (!blocked) {
      // Remove every block that touches this day. Older blocks may span
      // several days; trimming them would need two writes for little gain,
      // so a multi-day block is removed whole and its other days re-added.
      const touching = await db.availabilityBlock.findMany({
        where: { carId: params.id, startDate: { lte: end }, endDate: { gte: start } },
        select: { id: true, startDate: true, endDate: true },
      })
      await db.$transaction(async (tx) => {
        await tx.availabilityBlock.deleteMany({ where: { id: { in: touching.map((b) => b.id) } } })
        const keep = new Set<string>()
        for (const b of touching) {
          for (let t = b.startDate.getTime(); t <= b.endDate.getTime(); t += 86_400_000) {
            const k = dayKey(new Date(t))
            if (k !== day) keep.add(k)
          }
        }
        if (keep.size) {
          await tx.availabilityBlock.createMany({
            data: [...keep].map((k) => ({ carId: params.id, startDate: dayStart(k), endDate: dayEnd(k) })),
          })
        }
      })
      return NextResponse.json({ success: true })
    }

    const booked = await db.booking.findFirst({
      where: {
        carId: params.id,
        status: { in: [...OCCUPYING_BOOKING_STATUSES] },
        startDate: { lte: end },
        endDate: { gte: start },
      },
      select: { id: true },
    })
    if (booked) {
      return NextResponse.json(
        { error: 'This day is booked, so it can’t be blocked.' },
        { status: 409 },
      )
    }

    const existing = await db.availabilityBlock.findFirst({
      where: { carId: params.id, startDate: { lte: end }, endDate: { gte: start } },
      select: { id: true },
    })
    if (!existing) {
      await db.availabilityBlock.create({ data: { carId: params.id, startDate: start, endDate: end } })
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[POST /api/cars/[id]/availability]', error)
    return NextResponse.json({ error: 'We couldn’t save that. Please try again.' }, { status: 500 })
  }
}
