/**
 * How quickly an owner answers booking requests.
 *
 * CarOwnerProfile.avgResponseTimeMinutes is the average time, over the last 90
 * days, between a request reaching the owner and the owner accepting or
 * declining it. A request left to lapse counts as an answer that took the
 * whole window, so ignoring requests makes the number worse, not invisible.
 *
 * It is refreshed when an owner answers (app/api/bookings/[id]/confirm), when
 * a request lapses (app/api/cron/auto-confirm) and for every owner by the
 * daily owner score job, which also fills it in for owners who answered
 * before this existed. The car page shows it to renters.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db";

export const RESPONSE_LOOKBACK_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface AnsweredRequest {
  /** When the request reached the owner: fee paid, or made when no fee. */
  paymentConfirmedAt: Date | null;
  createdAt: Date;
  ownerConfirmedAt: Date | null;
  ownerRejectedAt: Date | null;
  requestExpiredAt: Date | null;
}

/** Minutes the owner took on one request, or null if it is still open. */
export function minutesToAnswer(r: AnsweredRequest): number | null {
  const answeredAt = r.ownerConfirmedAt ?? r.ownerRejectedAt ?? r.requestExpiredAt;
  if (!answeredAt) return null;
  const start = r.paymentConfirmedAt ?? r.createdAt;
  return Math.max(0, (answeredAt.getTime() - start.getTime()) / 60000);
}

/** Average minutes across answered and lapsed requests; null with none. */
export function averageResponseMinutes(rows: AnsweredRequest[]): number | null {
  const times = rows.map(minutesToAnswer).filter((m): m is number => m !== null);
  if (times.length === 0) return null;
  // At least a minute, so a very fast owner still shows a time.
  return Math.max(1, Math.round(times.reduce((a, b) => a + b, 0) / times.length));
}

type Db = PrismaClient | Prisma.TransactionClient;

/** Where clause for an owner's requests that were answered or lapsed recently. */
export function answeredRequestsWhere(ownerProfileId: string, now: Date): Prisma.BookingWhereInput {
  const since = new Date(now.getTime() - RESPONSE_LOOKBACK_DAYS * DAY_MS);
  return {
    car: { ownerId: ownerProfileId },
    createdAt: { gte: since },
    OR: [
      { ownerConfirmedAt: { not: null } },
      { ownerRejectedAt: { not: null } },
      { requestExpiredAt: { not: null } },
    ],
  };
}

export const answeredRequestSelect = {
  paymentConfirmedAt: true,
  createdAt: true,
  ownerConfirmedAt: true,
  ownerRejectedAt: true,
  requestExpiredAt: true,
} satisfies Prisma.BookingSelect;

/** Recompute and store one owner's average. Returns the new value. */
export async function refreshOwnerResponseTime(
  ownerProfileId: string,
  db: Db = prisma,
  now: Date = new Date(),
): Promise<number | null> {
  const rows = await db.booking.findMany({
    where: answeredRequestsWhere(ownerProfileId, now),
    select: answeredRequestSelect,
  });
  const avg = averageResponseMinutes(rows);
  await db.carOwnerProfile.update({
    where: { id: ownerProfileId },
    data: { avgResponseTimeMinutes: avg },
  });
  return avg;
}

/** The same, but a failure is logged rather than breaking the caller. */
export async function refreshOwnerResponseTimeQuietly(ownerProfileId: string): Promise<void> {
  try {
    await refreshOwnerResponseTime(ownerProfileId);
  } catch (error) {
    console.error("[response-time] refresh failed:", error);
  }
}
