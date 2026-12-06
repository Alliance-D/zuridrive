/**
 * lib/booking/weekdays.ts
 *
 * Calendar days and weekdays as an owner in Rwanda means them: in Kigali time.
 * Pure and client-safe, so the owner's calendar, the renter's date picker,
 * search and the booking endpoint all agree on what "Saturday the 12th" is.
 *
 * A car's open days are a bitmask over getDay(): bit 0 = Sunday … bit 6 =
 * Saturday (Car.availableWeekdays). A trip may only touch open days, counting
 * the pickup day and the return day.
 */

export const TIME_ZONE = 'Africa/Kigali'
/** Kigali is UTC+2 all year (no daylight saving). */
const KIGALI_OFFSET_MS = 2 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

export const EVERY_DAY = 0b1111111 // 127
export const WEEKENDS = (1 << 0) | (1 << 6) // Sunday + Saturday = 65
export const WEEKDAYS_ONLY = EVERY_DAY & ~WEEKENDS // Monday–Friday = 62

/** Monday-first display order, as getDay() numbers. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const

/** "2026-12-12" for the Kigali calendar day this instant falls on. */
export function dayKey(d: Date): string {
  return new Date(d.getTime() + KIGALI_OFFSET_MS).toISOString().slice(0, 10)
}

/** The instant a Kigali calendar day starts, from its key. */
export function dayStart(key: string): Date {
  return new Date(new Date(`${key}T00:00:00.000Z`).getTime() - KIGALI_OFFSET_MS)
}

/** The last millisecond of a Kigali calendar day, from its key. */
export function dayEnd(key: string): Date {
  return new Date(dayStart(key).getTime() + DAY_MS - 1)
}

/** getDay() of a Kigali calendar day key (0 = Sunday). */
export function weekdayOfKey(key: string): number {
  return new Date(`${key}T12:00:00.000Z`).getUTCDay()
}

export function isOpenWeekday(mask: number, weekday: number): boolean {
  return (mask & (1 << weekday)) !== 0
}

/** Every Kigali calendar day a trip touches, pickup and return days included. */
export function tripDayKeys(start: Date, end: Date): string[] {
  const first = dayKey(start)
  const last = dayKey(end < start ? start : end)
  const keys: string[] = []
  for (let t = dayStart(first).getTime(); t <= dayStart(last).getTime(); t += DAY_MS) {
    keys.push(dayKey(new Date(t)))
  }
  return keys
}

/** The first day of a trip that falls on a closed weekday, or null. */
export function firstClosedDay(mask: number, start: Date, end: Date): string | null {
  if ((mask & EVERY_DAY) === EVERY_DAY) return null
  return tripDayKeys(start, end).find((k) => !isOpenWeekday(mask, weekdayOfKey(k))) ?? null
}

/** "Saturday" in the reader's language, from a getDay() number. */
export function weekdayName(weekday: number, locale: string, style: 'long' | 'short' = 'long'): string {
  // 4 Jan 2026 was a Sunday, so 4 + weekday lands on the right day.
  const d = new Date(Date.UTC(2026, 0, 4 + weekday, 12))
  try {
    return new Intl.DateTimeFormat(locale === 'rw' ? 'rw-RW' : 'en-GB', { weekday: style, timeZone: 'UTC' }).format(d)
  } catch {
    return new Intl.DateTimeFormat('en-GB', { weekday: style, timeZone: 'UTC' }).format(d)
  }
}
