/**
 * PATCH /api/admin/referrals/[id]
 *   { action: "block", reason }  stops a referral that hasn't paid out
 *   { action: "unblock" }        lets it pay out again
 *
 * Rewards already given are never taken back here. Super Admin only. Logged.
 */

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { logAdminAction } from '@/lib/admin-logger'
import { authorisePromoCodes, firstIssue } from '@/lib/admin/promo-auth'

const Input = z.discriminatedUnion('action', [
  z.object({ action: z.literal('block'), reason: z.string().trim().min(3, 'Say why, in a few words.').max(300) }),
  z.object({ action: z.literal('unblock') }),
])

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorisePromoCodes()
  if (auth instanceof NextResponse) return auth

  const parsed = Input.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 })

  const referral = await prisma.referral.findUnique({ where: { id: params.id } })
  if (!referral) return NextResponse.json({ error: 'Referral not found.' }, { status: 404 })

  const blocking = parsed.data.action === 'block'
  const reason = parsed.data.action === 'block' ? `Stopped by an admin: ${parsed.data.reason}` : null
  const updated = await prisma.referral.updateMany({
    where: { id: referral.id, status: blocking ? 'PENDING' : 'BLOCKED' },
    data: blocking
      ? { status: 'BLOCKED', blockedReason: reason }
      : { status: referral.expiresAt > new Date() ? 'PENDING' : 'EXPIRED', blockedReason: null },
  })
  if (updated.count === 0) {
    return NextResponse.json(
      { error: blocking ? 'Only a referral still waiting can be stopped.' : 'This referral is not stopped.' },
      { status: 409 },
    )
  }

  await logAdminAction({
    actorId: auth.userId,
    action: 'REFERRAL_UPDATED',
    targetType: 'Referral',
    targetId: referral.id,
    targetUserId: referral.refereeId,
    description: blocking ? 'Stopped a referral' : 'Let a stopped referral pay out',
    reason: reason ?? undefined,
    metadata: {
      previous: { status: referral.status, blockedReason: referral.blockedReason },
      next: blocking ? { status: 'BLOCKED', blockedReason: reason } : { status: 'PENDING', blockedReason: null },
    },
  })

  return NextResponse.json({ success: true })
}
