/**
 * lib/rate-limit.ts — fixed-window rate limiting, counted in the database.
 *
 * Not in process memory. Every serverless instance has its own memory, so an
 * in-process counter quietly multiplies the allowance by however many
 * instances happen to be running — the same reason the OTP send counter lives
 * on the user row.
 *
 * Fixed windows, not a sliding log. A fixed window lets through up to twice
 * the limit across a boundary, which is the known cost; it is one row and one
 * write per request, where a sliding log is a row per request. For stopping
 * password guessing and bulk scraping that trade is the right way round.
 *
 * Counting is one statement. Reading the row and then writing it let a burst
 * of simultaneous requests all read the same count and all get through, which
 * is exactly the shape of a scripted guessing attack.
 *
 * Failing open is the default. If the counter itself errors, the request is
 * allowed: a database hiccup should not lock every visitor out of the site.
 * Limits that guard accounts or cost money (sign-in, codes, signups) pass
 * `failClosed` instead, because there a broken counter must not mean no limit.
 */

import { prisma } from "@/lib/db";

export interface RateLimitResult {
  allowed: boolean;
  /** Requests left in this window. */
  remaining: number;
  /** When the window resets. */
  resetAt: Date;
}

/**
 * Count one hit against `key`.
 *
 * @param key    What is being limited — include the dimension, e.g.
 *               `login:+250788000000` or `cars:203.0.113.4`.
 * @param limit  Hits allowed per window.
 * @param windowMs Window length in milliseconds.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
  opts: { failClosed?: boolean } = {},
): Promise<RateLimitResult> {
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowMs);

  try {
    // Start a window, count into the current one, or restart an expired one,
    // all in one statement, so concurrent requests each see their own count.
    const rows = await prisma.$queryRaw<{ count: number; expiresAt: Date }[]>`
      INSERT INTO "rate_limits" ("key", "count", "expiresAt")
      VALUES (${key}, 1, ${resetAt})
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "rate_limits"."expiresAt" <= ${now} THEN 1
                       ELSE "rate_limits"."count" + 1 END,
        "expiresAt" = CASE WHEN "rate_limits"."expiresAt" <= ${now} THEN ${resetAt}
                           ELSE "rate_limits"."expiresAt" END
      RETURNING "count", "expiresAt"`;

    const row = rows[0]!;
    const count = Number(row.count);
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      resetAt: row.expiresAt,
    };
  } catch (error) {
    if (opts.failClosed) {
      console.error(`[rate-limit] counter failed for "${key}" — refusing`, error);
      return { allowed: false, remaining: 0, resetAt };
    }
    console.error(`[rate-limit] counter failed for "${key}" — allowing`, error);
    return { allowed: true, remaining: limit, resetAt };
  }
}

/**
 * The caller's address, as best it can be known behind a proxy.
 *
 * Vercel and most proxies set x-forwarded-for; the first entry is the client.
 * A header can be forged, so this is a throttling key rather than an identity —
 * never use it for authorisation.
 */
export function clientIp(req: {
  headers: { get(name: string): string | null };
}): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

/** Standard headers so a client can back off rather than hammer. */
export function rateLimitHeaders(r: RateLimitResult): Record<string, string> {
  return {
    "X-RateLimit-Remaining": String(r.remaining),
    "X-RateLimit-Reset": String(Math.ceil(r.resetAt.getTime() / 1000)),
    ...(r.allowed
      ? {}
      : {
          "Retry-After": String(
            Math.max(1, Math.ceil((r.resetAt.getTime() - Date.now()) / 1000)),
          ),
        }),
  };
}
