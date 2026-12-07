/**
 * PUT /api/admin/promotions/[id] — save changes to a promotion, including
 * switching it off. Promotions are never deleted, so the history stays.
 * Communications or Super Admin. Logged with what changed.
 */

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { logAdminAction } from '@/lib/admin-logger'
import { PromotionInput, changes } from '@/lib/admin/promotion-input'
import { authorisePromotions, firstIssue } from '@/lib/admin/promo-auth'

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorisePromotions()
  if (auth instanceof NextResponse) return auth

  const before = await prisma.promotion.findUnique({ where: { id: params.id } })
  if (!before) return NextResponse.json({ error: 'That promotion no longer exists.' }, { status: 404 })

  const parsed = PromotionInput.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 })
  const data = parsed.data

  if (data.promoCode && !(await prisma.promoCode.findUnique({ where: { code: data.promoCode }, select: { id: true } }))) {
    return NextResponse.json({ error: `There is no promo code ${data.promoCode}. Create it first.` }, { status: 400 })
  }

  const diff = changes(before, data)
  if (diff.changed.length === 0) return NextResponse.json({ success: true })

  await prisma.promotion.update({ where: { id: before.id }, data })

  await logAdminAction({
    actorId: auth.userId,
    action: 'PROMOTION_UPDATED',
    targetType: 'Promotion',
    targetId: before.id,
    description:
      diff.changed.length === 1 && diff.changed[0] === 'isActive'
        ? `${data.isActive ? 'Switched on' : 'Switched off'} promotion "${data.name}"`
        : `Changed promotion "${data.name}"`,
    metadata: { previous: diff.previous, next: diff.next },
  })

  return NextResponse.json({ success: true })
}
