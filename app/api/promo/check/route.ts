/**
 * POST /api/promo/check  { code, fee, carId }
 *
 * Tells the booking form what a promo code takes off the booking fee, so the
 * renter sees it before they book. Only a preview: the booking itself checks
 * the code again and works the discount out from its own prices
 * (app/api/bookings/route.ts). Rate limited, so codes can't be guessed.
 */

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { checkPromoCode } from '@/lib/promo'
import { paymentsEnabled } from '@/lib/payments'
import { clientIp, rateLimit, rateLimitHeaders } from '@/lib/rate-limit'

const Schema = z.object({
  code: z.string().trim().min(1).max(40),
  fee: z.number().int().min(0).max(100_000_000),
  carId: z.string().min(1).max(40),
})

export async function POST(req: NextRequest) {
  const limit = await rateLimit(`promo:${clientIp(req)}`, 20, 15 * 60 * 1000)
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, reason: 'tooMany' },
      { status: 429, headers: rateLimitHeaders(limit) },
    )
  }

  const parsed = Schema.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) {
    return NextResponse.json({ ok: false, reason: 'unknown' }, { status: 400 })
  }
  // No booking fee is collected yet, so there is nothing to take a code off.
  if (!paymentsEnabled()) {
    return NextResponse.json({ ok: false, reason: 'noFee' })
  }

  const car = await prisma.car.findUnique({
    where: { id: parsed.data.carId },
    select: { country: { select: { currency: true } } },
  })
  if (!car) {
    return NextResponse.json({ ok: false, reason: 'unknown' }, { status: 404 })
  }

  const session = await getSession()
  const result = await checkPromoCode({
    code: parsed.data.code,
    userId: session?.user?.id ?? null,
    fee: parsed.data.fee,
    currency: car.country.currency,
  })

  return NextResponse.json(
    result.ok
      ? { ok: true, code: result.code.code, discount: result.discount }
      : { ok: false, reason: result.reason },
  )
}
