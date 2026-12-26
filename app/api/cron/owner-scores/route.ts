/**
 * GET /api/cron/owner-scores — runs nightly (04:00 Kigali).
 *
 * Scores every owner over the last 90 days (lib/owner-score.ts), refreshes
 * their response time, and re-checks Top Owner / Rising Owner badges that are
 * due. Safe to run any number of times: badges only change once a month.
 */

import { NextRequest, NextResponse } from 'next/server'
import { runOwnerScoreJob } from '@/lib/owner-score'

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  // Without a secret configured, refuse everyone rather than accept "Bearer undefined".
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const result = await runOwnerScoreJob()
    return NextResponse.json({ ok: true, ...result })
  } catch (error) {
    console.error('[cron/owner-scores]', error)
    return NextResponse.json({ error: 'Owner scores failed.' }, { status: 500 })
  }
}
