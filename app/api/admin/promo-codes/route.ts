/**
 * POST /api/admin/promo-codes — create a promo code. Super Admin only.
 */

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { logAdminAction } from '@/lib/admin-logger'
import { PromoCodeInput } from '@/lib/admin/promotion-input'
import { authorisePromoCodes, firstIssue } from '@/lib/admin/promo-auth'
import { describeDiscount } from '@/lib/promo'

export async function POST(req: NextRequest) {
  const auth = await authorisePromoCodes()
  if (auth instanceof NextResponse) return auth

  const parsed = PromoCodeInput.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 })
  const data = parsed.data

  if (await prisma.promoCode.findUnique({ where: { code: data.code }, select: { id: true } })) {
    return NextResponse.json({ error: `${data.code} already exists. Choose another code.` }, { status: 409 })
  }

  const code = await prisma.promoCode.create({ data: { ...data, createdById: auth.userId } })

  await logAdminAction({
    actorId: auth.userId,
    action: 'PROMO_CODE_UPDATED',
    targetType: 'PromoCode',
    targetId: code.id,
    description: `Created promo code ${code.code}: ${describeDiscount(code)} off the booking fee`,
  })

  return NextResponse.json({ success: true, id: code.id })
}
