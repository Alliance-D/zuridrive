/**
 * PATCH /api/admin/promo-codes/settings  { promoMonthlyCap: number | null }
 *
 * The most promo codes may take off booking fees in one Kigali month. Null
 * means no limit. Super Admin only. Logged.
 */

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { logAdminAction } from '@/lib/admin-logger'
import { getPlatformSettings, SETTINGS_ID } from '@/lib/platform-settings'
import { authorisePromoCodes, firstIssue } from '@/lib/admin/promo-auth'

const Schema = z.object({
  promoMonthlyCap: z.number().int().min(0, "The limit can't be negative.").max(1_000_000_000).nullable(),
})

export async function PATCH(req: NextRequest) {
  const auth = await authorisePromoCodes()
  if (auth instanceof NextResponse) return auth

  const parsed = Schema.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 })

  const { promoMonthlyCap: previous } = await getPlatformSettings()
  const next = parsed.data.promoMonthlyCap
  if (previous === next) return NextResponse.json({ success: true })

  await prisma.platformSetting.upsert({
    where: { id: SETTINGS_ID },
    create: { id: SETTINGS_ID, promoMonthlyCap: next },
    update: { promoMonthlyCap: next, updatedById: auth.userId },
  })

  await logAdminAction({
    actorId: auth.userId,
    action: 'PROMO_CODE_UPDATED',
    targetType: 'PlatformSetting',
    targetId: SETTINGS_ID,
    description: 'Changed the monthly limit on promo code discounts',
    metadata: { previous: { promoMonthlyCap: previous }, next: { promoMonthlyCap: next } },
  })

  return NextResponse.json({ success: true })
}
