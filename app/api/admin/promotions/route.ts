/**
 * POST /api/admin/promotions — create a promotion.
 * Communications or Super Admin. Logged in the audit log.
 */

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { logAdminAction } from '@/lib/admin-logger'
import { PromotionInput } from '@/lib/admin/promotion-input'
import { authorisePromotions, firstIssue } from '@/lib/admin/promo-auth'

export async function POST(req: NextRequest) {
  const auth = await authorisePromotions()
  if (auth instanceof NextResponse) return auth

  const parsed = PromotionInput.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 })
  const data = parsed.data

  if (data.promoCode && !(await prisma.promoCode.findUnique({ where: { code: data.promoCode }, select: { id: true } }))) {
    return NextResponse.json({ error: `There is no promo code ${data.promoCode}. Create it first.` }, { status: 400 })
  }

  const promotion = await prisma.promotion.create({ data: { ...data, createdById: auth.userId } })

  await logAdminAction({
    actorId: auth.userId,
    action: 'PROMOTION_UPDATED',
    targetType: 'Promotion',
    targetId: promotion.id,
    description: `Created promotion "${promotion.name}"`,
  })

  return NextResponse.json({ success: true, id: promotion.id })
}
