/**
 * lib/booking/pricing.ts
 * 
 * Server-side price calculation for ZuriDrive bookings.
 * Commission (20%) applies ONLY to base rental + driver surcharge.
 * Deposit and delivery fees are NEVER subject to commission.
 * All values are integers in RWF — no decimals ever.
 */

import { RentalType, TripScope } from '@prisma/client'
import { DEFAULT_COMMISSION_RATE_PERCENT } from '@/lib/platform-settings'

export interface PricingInput {
  /**
   * Ignored: the rate always follows the length of the trip (see
   * rentalTypeForDays). Kept optional so older callers still compile.
   */
  rentalType?: RentalType
  tripScope: TripScope | null     // IN_CITY | OUTSIDE_CITY — ignored for 30+ days
  startDate: Date
  endDate: Date
  withDriver: boolean
  deliveryFee: number             // 0 if no custom delivery
  /**
   * Platform commission as a percent integer. Defaults to the platform value.
   * Injectable so the Super Admin settings (step 13) can change it without
   * making this pure function async — it runs client-side for live previews.
   */
  commissionRatePercent?: number
  pricingMatrix: {
    perDayInCity: number
    perDayOutsideCity: number
    perWeekInCity: number
    perWeekOutsideCity: number
    perMonth: number
    driverSurchargePerDay: number
    depositAmount: number
    depositEnabled: boolean
  }
}

export interface PricingBreakdown {
  // Duration
  durationDays: number
  durationWeeks: number
  durationMonths: number

  /** Which of the owner's rates applies, decided by the number of days. */
  rentalType: RentalType

  // Rates applied
  /**
   * The parts of "8 days × RWF 30,000 (weekly rate, in-city)", not the
   * sentence. The sentence has to be built in the reader's language, and this
   * function is called from API routes and cron with no locale to hand.
   * `unit` names the rate used; `count` is always days; `rate` is per day.
   */
  baseRateDetail: {
    unit: 'DAY' | 'WEEK' | 'MONTH'
    count: number
    rate: number
    scope: 'IN_CITY' | 'OUTSIDE_CITY' | null
  }
  baseRate: number                // per-day rate actually charged
  baseAmount: number              // total base

  // Driver
  driverSurcharge: { count: number; rate: number } | null
  driverSurchargePerDay: number
  driverSurchargeTotal: number

  // Delivery
  deliveryFee: number

  // Subtotal (commissionable)
  commissionableSubtotal: number  // base + driver only

  // Commission
  commissionRate: number          // Percent, e.g. 20 — matches Commission.rate (Int)
  commissionAmount: number        // what platform takes

  // Deposit (completely separate, never commissionable)
  depositAmount: number
  depositEnabled: boolean

  // Totals
  subtotalBeforeDeposit: number   // base + driver + delivery
  totalChargedNow: number         // subtotal + deposit
  ownerEarnings: number           // 80% of commissionable subtotal
}

// Stored as a percent integer so it round-trips cleanly into Commission.rate
// and Booking.commissionRate, both of which are Int columns.
// The default lives in lib/platform-settings.ts.

/**
 * Calculate the number of days between two dates (inclusive of start day)
 */
export function calcDurationDays(start: Date, end: Date): number {
  const ms = end.getTime() - start.getTime()
  return Math.max(1, Math.ceil(ms / (1000 * 60 * 60 * 24)))
}

/** Trips this long or longer use the weekly rate. */
export const WEEKLY_RATE_FROM_DAYS = 7
/** Trips this long or longer use the monthly rate. */
export const MONTHLY_RATE_FROM_DAYS = 30

/**
 * The rate a trip of this many days uses. The renter never chooses it:
 *   1–6 days   → the daily rate
 *   7–29 days  → the weekly rate, charged per day (weekly ÷ 7)
 *   30+ days   → the monthly rate, charged per day (monthly ÷ 30)
 */
export function rentalTypeForDays(days: number): RentalType {
  if (days >= MONTHLY_RATE_FROM_DAYS) return 'PER_MONTH'
  if (days >= WEEKLY_RATE_FROM_DAYS) return 'PER_WEEK'
  return 'PER_DAY'
}

/**
 * The per-day price each rate works out to, rounded to the franc. Shown to
 * owners while they set prices and to renters on the car page.
 */
export function perDayRates(m: {
  perDayInCity: number
  perDayOutsideCity: number
  perWeekInCity: number
  perWeekOutsideCity: number
  perMonth: number
}) {
  return {
    dayInCity: m.perDayInCity,
    dayOutsideCity: m.perDayOutsideCity,
    weekInCity: Math.round(m.perWeekInCity / 7),
    weekOutsideCity: Math.round(m.perWeekOutsideCity / 7),
    month: Math.round(m.perMonth / 30),
  }
}

/**
 * Main pricing calculator — pure function, no DB calls.
 * Called both client-side (preview) and server-side (booking creation).
 */
export function calculateBookingPrice(input: PricingInput): PricingBreakdown {
  const { startDate, endDate, withDriver, deliveryFee, pricingMatrix } = input
  const commissionRatePercent =
    input.commissionRatePercent ?? DEFAULT_COMMISSION_RATE_PERCENT

  const durationDays = calcDurationDays(startDate, endDate)
  const durationWeeks = Math.ceil(durationDays / 7)
  const durationMonths = Math.ceil(durationDays / 30)

  // The rate follows the length of the trip, and is always charged per day:
  // a longer trip gets a cheaper day, never a rounded-up week or month.
  const rentalType = rentalTypeForDays(durationDays)
  const tripScope = rentalType === 'PER_MONTH' ? null : input.tripScope
  const rates = perDayRates(pricingMatrix)
  const outside = tripScope === 'OUTSIDE_CITY'

  const baseRate =
    rentalType === 'PER_DAY'
      ? (outside ? rates.dayOutsideCity : rates.dayInCity)
      : rentalType === 'PER_WEEK'
        ? (outside ? rates.weekOutsideCity : rates.weekInCity)
        : rates.month
  const baseAmount = baseRate * durationDays
  const baseRateDetail: PricingBreakdown['baseRateDetail'] = {
    unit: rentalType === 'PER_DAY' ? 'DAY' : rentalType === 'PER_WEEK' ? 'WEEK' : 'MONTH',
    count: durationDays,
    rate: baseRate,
    scope: tripScope,
  }

  // --- Driver surcharge (per day always, even on weekly/monthly bookings) ---
  const driverSurchargePerDay = pricingMatrix.driverSurchargePerDay
  const driverSurchargeTotal = withDriver ? driverSurchargePerDay * durationDays : 0
  const driverSurcharge = withDriver
    ? { count: durationDays, rate: driverSurchargePerDay }
    : null

  // --- Commissionable subtotal: base + driver ONLY ---
  const commissionableSubtotal = baseAmount + driverSurchargeTotal
  const commissionAmount = Math.round(
    (commissionableSubtotal * commissionRatePercent) / 100,
  )
  const ownerEarnings = commissionableSubtotal - commissionAmount

  // --- Deposit (separate, never commissionable) ---
  const depositAmount = pricingMatrix.depositEnabled ? pricingMatrix.depositAmount : 0

  // --- Final totals ---
  const subtotalBeforeDeposit = baseAmount + driverSurchargeTotal + deliveryFee
  const totalChargedNow = subtotalBeforeDeposit + depositAmount

  return {
    rentalType,
    durationDays,
    durationWeeks,
    durationMonths,
    baseRateDetail,
    baseRate,
    baseAmount,
    driverSurcharge,
    driverSurchargePerDay,
    driverSurchargeTotal,
    deliveryFee,
    commissionableSubtotal,
    commissionRate: commissionRatePercent,
    commissionAmount,
    depositAmount,
    depositEnabled: pricingMatrix.depositEnabled,
    subtotalBeforeDeposit,
    totalChargedNow,
    ownerEarnings,
  }
}
