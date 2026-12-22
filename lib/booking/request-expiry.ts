/**
 * How long an owner has to answer a booking request before it lapses.
 *
 * Requests used to confirm themselves after 2 hours. They now expire instead
 * (app/api/cron/auto-confirm), so a request nobody looked at never becomes a
 * trip, and fake requests cannot hold a car's dates for long.
 *
 * The window is the admin setting "Owner confirmation (hours)"
 * (PlatformSettings.ownerConfirmWindowHours), so the job, the owner's
 * countdown and every message that names the hours change together when it
 * does. The clock starts when the request reached the owner: when its fee
 * cleared, or, with no fee collected, when it was made.
 */
import { getPlatformSettings } from "@/lib/platform-settings";

/** The owner's answer window, in hours, as the admin has set it. */
export async function requestWindowHours(): Promise<number> {
  return (await getPlatformSettings()).ownerConfirmWindowHours;
}

export function hoursToMs(hours: number): number {
  return hours * 60 * 60 * 1000;
}

export function requestExpiresAt(
  b: { paymentConfirmedAt: Date | null; createdAt: Date },
  hours: number,
): Date {
  return new Date((b.paymentConfirmedAt ?? b.createdAt).getTime() + hoursToMs(hours));
}
