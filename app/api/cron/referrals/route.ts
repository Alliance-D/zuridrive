/**
 * GET /api/cron/referrals — runs hourly.
 *
 * Pays out referrals whose friend has finished a first trip, and expires the
 * ones that ran out of time (lib/referrals.ts). Safe to run any number of
 * times.
 */

import { NextRequest, NextResponse } from 'next/server'
import { settleReferrals } from '@/lib/referrals'

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  // Without a secret configured, refuse everyone rather than accept "Bearer undefined".
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    return NextResponse.json({ ok: true, ...(await settleReferrals()) })
  } catch (error) {
    console.error('[cron/referrals]', error)
    return NextResponse.json({ error: 'Referral payouts failed.' }, { status: 500 })
  }
}
