/**
 * GET /api/cron/featured — runs hourly.
 *
 * Re-derives which cars are featured (lib/featured.ts): ends admin picks on
 * their end date, and catches plan changes made by payment, which don't call
 * the sync themselves. Safe to run any number of times.
 */

import { NextRequest, NextResponse } from 'next/server'
import { syncFeatured } from '@/lib/featured'

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  // Without a secret configured, refuse everyone rather than accept "Bearer undefined".
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const { featured, overLimit } = await syncFeatured()
    return NextResponse.json({ ok: true, featured: featured.length, overLimit: overLimit.length })
  } catch (error) {
    console.error('[cron/featured]', error)
    return NextResponse.json({ error: 'Featured sync failed.' }, { status: 500 })
  }
}
