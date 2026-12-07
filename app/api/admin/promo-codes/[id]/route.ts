/**
 * PUT /api/admin/promo-codes/[id] — save changes to a promo code, including
 * switching it off. Once a code has been used, its code and discount can't
 * change, so past bookings keep meaning what they said: make a new code
 * instead. Super Admin only. Logged with what changed.
 */

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { logAdminAction } from '@/lib/admin-logger'
import { PromoCodeInput, changes } from '@/lib/admin/promotion-input'
import { authorisePromoCodes, firstIssue } from '@/lib/admin/promo-auth'

const LOCKED_ONCE_USED = ['code', 'discountType', 'discountValue', 'maxDiscount', 'currency'] as const

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorisePromoCodes()
  if (auth instanceof NextResponse) return auth

  const before = await prisma.promoCode.findUnique({
    where: { id: params.id },
    include: { _count: { select: { redemptions: true } } },
  })
  if (!before) return NextResponse.json({ error: 'That promo code no longer exists.' }, { status: 404 })

  const parsed = PromoCodeInput.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 })
  const data = parsed.data

  const { _count, ...current } = before
  if (_count.redemptions > 0 && LOCKED_ONCE_USED.some((k) => data[k] !== current[k])) {
    return NextResponse.json(
      { error: "This code has been used, so its code and discount can't change. Create a new code instead." },
      { status: 409 },
    )
  }
  if (data.code !== current.code && (await prisma.promoCode.findUnique({ where: { code: data.code }, select: { id: true } }))) {
    return NextResponse.json({ error: `${data.code} already exists. Choose another code.` }, { status: 409 })
  }

  const diff = changes(current, data)
  if (diff.changed.length === 0) return NextResponse.json({ success: true })

  await prisma.promoCode.update({ where: { id: before.id }, data })

  await logAdminAction({
    actorId: auth.userId,
    action: 'PROMO_CODE_UPDATED',
    targetType: 'PromoCode',
    targetId: before.id,
    description:
      diff.changed.length === 1 && diff.changed[0] === 'isActive'
        ? `${data.isActive ? 'Switched on' : 'Switched off'} promo code ${data.code}`
        : `Changed promo code ${data.code}`,
    metadata: { previous: diff.previous, next: diff.next },
  })

  return NextResponse.json({ success: true })
}
