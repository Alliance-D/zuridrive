/**
 * lib/legal.ts — which version of the terms someone agreed to.
 *
 * "They accepted the terms" is only worth saying if you can say *which* terms.
 * A platform that changes its cancellation policy and then points at a
 * signature from before the change is claiming something it cannot support —
 * and a renter disputing a withheld deposit is entitled to see the rules as
 * they stood on the day they booked.
 *
 * So acceptance records a version, not just a timestamp.
 *
 * ── Changing the terms ───────────────────────────────────────────────────────
 *
 * Bump TERMS_VERSION whenever the terms or the privacy policy change in a way
 * that affects what somebody agreed to — a new fee, a different cancellation
 * window, a new use of their data. Fixing a typo does not count.
 *
 * The date is the version. It reads clearly in a dispute ("you accepted the
 * terms of 24 August 2026") in a way that "v3" does not, and it sorts.
 */

/** The terms currently in force. ISO date. */
export const TERMS_VERSION = "2026-12-07";

/**
 * Whether an acceptance is still current.
 *
 * Somebody who agreed to an older version has not agreed to this one. What to
 * do about that is a product decision — most changes do not warrant stopping
 * people at the door — but the platform should at least be able to tell.
 */
export function acceptanceIsCurrent(version: string | null | undefined): boolean {
  return version === TERMS_VERSION;
}
