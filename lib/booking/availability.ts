/**
 * lib/booking/availability.ts
 *
 * Checks whether a date range is available for a given car.
 * Considers: owner's AvailabilityBlock records + existing confirmed bookings.
 * Returns detailed conflict info so the UI can show helpful messages.
 */

import { db } from '@/lib/db'
import { firstClosedDay, dayKey, dayStart, tripDayKeys } from '@/lib/booking/weekdays'
import { noticeMet } from '@/lib/booking/notice'

/**
 * Booking states that actually occupy the car.
 *
 * Exported because search filters on the same thing. Two copies of this list
 * would drift, and the way it fails is that search offers a car the booking
 * endpoint then refuses - the visitor picks dates, gets a result, and is told
 * no at the last step.
 */
export const OCCUPYING_BOOKING_STATUSES = [
  'PAYMENT_CONFIRMED',
  'AWAITING_OWNER_CONFIRMATION',
  'CONFIRMED',
  'ACTIVE',
] as const

export interface AvailabilityCheckResult {
  available: boolean
  reason?: 'OWNER_BLOCKED' | 'BOOKING_CONFLICT' | 'BELOW_MINIMUM_DURATION' | 'CLOSED_WEEKDAY' | 'NOTICE_TOO_SHORT'
  /** English fallback; the booking form shows its own translated text by reason. */
  message?: string
  /** Numbers the translated text needs, e.g. the minimum days. */
  params?: Record<string, number>
}

/**
 * Check if a car is available for a given date range.
 * Called server-side before creating a booking.
 */
export async function checkCarAvailability(
  carId: string,
  startDate: Date,
  endDate: Date,
): Promise<AvailabilityCheckResult> {
  // 1. Check owner's minimum booking duration
  const car = await db.car.findUnique({
    where: { id: carId },
    // minBookingDays lives on Car — PricingMatrix has no such column.
    select: { minBookingDays: true, availableWeekdays: true, minNoticeHours: true },
  })

  if (car?.minBookingDays) {
    const requestedDays = Math.ceil(
      (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24),
    )
    if (requestedDays < car.minBookingDays) {
      return {
        available: false,
        reason: 'BELOW_MINIMUM_DURATION',
        params: { days: car.minBookingDays },
        message: `This car requires a minimum booking of ${car.minBookingDays} day${car.minBookingDays > 1 ? 's' : ''}.`,
      }
    }
  }

  // 1b. The notice the owner needs before a pickup.
  if (car && !noticeMet(startDate, car.minNoticeHours)) {
    return {
      available: false,
      reason: 'NOTICE_TOO_SHORT',
      params: { hours: car.minNoticeHours },
      message: `The owner needs at least ${car.minNoticeHours} hour${car.minNoticeHours === 1 ? '' : 's'} notice before pickup. Please choose a later pickup.`,
    }
  }

  // 2. The owner's open weekdays, e.g. weekends only. Pickup and return days
  //    count: the car is out on both.
  if (car && firstClosedDay(car.availableWeekdays, startDate, endDate)) {
    return {
      available: false,
      reason: 'CLOSED_WEEKDAY',
      message: 'The owner only rents this car on certain days of the week, and your trip includes a day they do not.',
    }
  }

  // 3. Check owner's manual availability blocks
  const ownerBlock = await db.availabilityBlock.findFirst({
    where: {
      carId,
      // Overlap condition: block starts before end AND block ends after start
      startDate: { lte: endDate },
      endDate: { gte: startDate },
    },
  })

  if (ownerBlock) {
    return {
      available: false,
      reason: 'OWNER_BLOCKED',
      message: 'The owner has marked these dates as unavailable.',
    }
  }

  // 4. Check existing confirmed/active bookings for conflicts
  const conflictingBooking = await db.booking.findFirst({
    where: {
      carId,
      // Only statuses that actually occupy the car
      status: { in: [...OCCUPYING_BOOKING_STATUSES] },
      startDate: { lte: endDate },
      endDate: { gte: startDate },
    },
  })

  if (conflictingBooking) {
    return {
      available: false,
      reason: 'BOOKING_CONFLICT',
      message: 'These dates overlap with an existing booking. Please choose different dates.',
    }
  }

  return { available: true }
}

/**
 * The Kigali days from today on that a renter can't have the car: each day an
 * owner has blocked, and each day a booking touches (pickup and return days
 * included). Returned as plain day keys, deliberately without saying which is
 * which, so the public calendar never shows another renter's trip or an
 * owner's private plans.
 */
export async function getUnavailableDays(carId: string): Promise<string[]> {
  const from = dayStart(dayKey(new Date()))
  const [ownerBlocks, bookings] = await Promise.all([
    db.availabilityBlock.findMany({
      where: { carId, endDate: { gte: from } },
      select: { startDate: true, endDate: true },
    }),
    db.booking.findMany({
      where: {
        carId,
        status: { in: [...OCCUPYING_BOOKING_STATUSES] },
        endDate: { gte: from },
      },
      select: { startDate: true, endDate: true },
    }),
  ])

  const today = dayKey(new Date())
  const days = new Set<string>()
  for (const r of [...ownerBlocks, ...bookings]) {
    for (const k of tripDayKeys(r.startDate, r.endDate)) if (k >= today) days.add(k)
  }
  return [...days].sort()
}
