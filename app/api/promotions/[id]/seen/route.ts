/**
 * POST /api/promotions/[id]/seen
 *
 * A signed-in person was shown a popup, so it never shows to them again on
 * any device. Visitors who aren't signed in are remembered in the browser
 * only, and get a plain 204.
 */

import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { prisma } from '@/lib/db'

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const session = await getSession()
  if (!session?.user?.id) return new NextResponse(null, { status: 204 })

  const promotion = await prisma.promotion.findUnique({ where: { id: params.id }, select: { id: true } })
  if (!promotion) return NextResponse.json({ error: 'Not found.' }, { status: 404 })

  await prisma.promotionDismissal.upsert({
    where: { promotionId_userId: { promotionId: promotion.id, userId: session.user.id } },
    create: { promotionId: promotion.id, userId: session.user.id },
    update: {},
  })
  return new NextResponse(null, { status: 204 })
}
