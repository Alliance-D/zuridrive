/**
 * lib/booking/notice.ts
 *
 * "Notice you need": how many hours before pickup an owner wants a request.
 * A booking request is refused if it arrives later than that. Pure and
 * client-safe, so the owner's form, the renter's date picker, search and the
 * booking endpoint share one rule.
 */

/** The choices an owner is offered, in hours. 0 = no notice needed. */
export const NOTICE_OPTIONS = [0, 1, 2, 3, 6, 12, 24, 48, 72] as const

const HOUR = 60 * 60 * 1000

/** True if a pickup at `pickup` still gives the owner `hours` of notice. */
export function noticeMet(pickup: Date, hours: number, now: Date = new Date()): boolean {
  return hours <= 0 || pickup.getTime() - now.getTime() >= hours * HOUR
}

/** Whole hours from now until pickup (negative if it has passed). */
export function hoursUntil(pickup: Date, now: Date = new Date()): number {
  return Math.floor((pickup.getTime() - now.getTime()) / HOUR)
}
