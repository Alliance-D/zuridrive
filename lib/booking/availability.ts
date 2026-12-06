/**
 * lib/booking/availability.ts
 *
 * Checks whether a date range is available for a given car.
 * Considers: owner's AvailabilityBlock records + existing confirmed bookings.
 * Returns detailed conflict info so the UI can show helpful messages.
 */

import { db } from '@/lib/db'
import { firstClosedDay } from '@/lib/booking/weekdays'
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
  message?: string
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
        message: `This car requires a minimum booking of ${car.minBookingDays} day${car.minBookingDays > 1 ? 's' : ''}.`,
      }
    }
  }

  // 1b. The notice the owner needs before a pickup.
  if (car && !noticeMet(startDate, car.minNoticeHours)) {
    return {
      available: false,
      reason: 'NOTICE_TOO_SHORT',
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
 * Get all blocked date ranges for a car (for calendar UI rendering).
 * Returns owner blocks + booked ranges merged into a single array.
 */
export async function getBlockedDates(
  carId: string,
): Promise<Array<{ start: Date; end: Date; reason: 'OWNER_BLOCKED' | 'BOOKED' }>> {
  const now = new Date()
  const [ownerBlocks, bookings] = await Promise.all([
    db.availabilityBlock.findMany({
      where: { carId, endDate: { gte: now } },
      select: { startDate: true, endDate: true },
    }),
    db.booking.findMany({
      where: {
        carId,
        status: { in: [...OCCUPYING_BOOKING_STATUSES] },
        endDate: { gte: now },
      },
      select: { startDate: true, endDate: true },
    }),
  ])

  return [
    ...ownerBlocks.map((b) => ({ start: b.startDate, end: b.endDate, reason: 'OWNER_BLOCKED' as const })),
    ...bookings.map((b) => ({ start: b.startDate, end: b.endDate, reason: 'BOOKED' as const })),
  ]
}
