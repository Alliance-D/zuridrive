/**
 * PATCH /api/admin/referrals/settings — switches referrals on or off and sets
 * the amounts, time limit and caps (lib/referrals.ts). Super Admin only,
 * because it gives money away. Logged with what changed.
 */

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { logAdminAction } from '@/lib/admin-logger'
import { getPlatformSettings, SETTINGS_ID } from '@/lib/platform-settings'
import { authorisePromoCodes, firstIssue } from '@/lib/admin/promo-auth'
import { changes } from '@/lib/admin/promotion-input'

const amount = z.number().int().min(0, "Amounts can't be negative.").max(1_000_000, 'That amount is too large.')

const ReferralSettingsInput = z.object({
  referralsEnabled: z.boolean(),
  referralWelcomeAmount: amount,
  referralRewardAmount: amount,
  referralOwnerFreeMonths: z.number().int().min(0).max(12, 'At most 12 free months.'),
  referralQualifyDays: z.number().int().min(7, 'Give friends at least 7 days.').max(365, 'At most 365 days.'),
  referralMaxPerMonth: z.number().int().min(1, 'Allow at least 1 reward a month.').max(100, 'At most 100 a month.'),
  referralCreditExpiryDays: z.number().int().min(7, 'Credit must last at least 7 days.').max(365, 'At most 365 days.'),
})

export async function PATCH(req: NextRequest) {
  const auth = await authorisePromoCodes()
  if (auth instanceof NextResponse) return auth

  const parsed = ReferralSettingsInput.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 })

  const current = await getPlatformSettings()
  const before = Object.fromEntries(
    Object.keys(parsed.data).map((k) => [k, current[k as keyof typeof parsed.data]]),
  )
  const diff = changes(before, parsed.data)
  if (diff.changed.length === 0) return NextResponse.json({ success: true })

  await prisma.platformSetting.upsert({
    where: { id: SETTINGS_ID },
    create: { id: SETTINGS_ID, ...parsed.data },
    update: { ...parsed.data, updatedById: auth.userId },
  })

  await logAdminAction({
    actorId: auth.userId,
    action: 'REFERRAL_UPDATED',
    targetType: 'PlatformSetting',
    targetId: SETTINGS_ID,
    description:
      current.referralsEnabled !== parsed.data.referralsEnabled
        ? parsed.data.referralsEnabled
          ? 'Switched referrals on'
          : 'Switched referrals off'
        : 'Changed referral settings',
    metadata: diff,
  })

  return NextResponse.json({ success: true })
}
