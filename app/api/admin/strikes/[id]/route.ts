/**
 * POST /api/admin/strikes/[id] — excuse an owner strike.
 *
 * For a cancellation that turned out to have a valid reason. The strike stays
 * on the record, marked excused with who did it and why, and stops counting
 * toward suspension. Requires USER_MANAGER and is written to the audit log.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { requireModuleAccess } from '@/lib/api-guard'
import { logAdminAction } from '@/lib/admin-logger'
import { z } from 'zod'

const Schema = z.object({ note: z.string().trim().min(5).max(500) })

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorised.' }, { status: 401 })
  }
  if (!(await requireModuleAccess(session.user.id, 'USER_MANAGER'))) {
    return NextResponse.json({ error: 'Access denied.' }, { status: 403 })
  }

  const parsed = Schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Please say why this strike is excused (at least 5 characters).' },
      { status: 400 },
    )
  }

  const claimed = await prisma.ownerStrike.updateMany({
    where: { id: params.id, excusedAt: null },
    data: {
      excusedAt: new Date(),
      excusedById: session.user.id,
      excuseNote: parsed.data.note,
    },
  })
  if (claimed.count === 0) {
    return NextResponse.json(
      { error: 'This strike was not found or is already excused.' },
      { status: 404 },
    )
  }

  const strike = await prisma.ownerStrike.findUnique({
    where: { id: params.id },
    select: { ownerId: true, owner: { select: { userId: true } }, booking: { select: { reference: true } } },
  })

  await logAdminAction({
    actorId: session.user.id,
    action: 'OWNER_STRIKE_EXCUSED',
    targetType: 'OwnerStrike',
    targetId: params.id,
    targetUserId: strike?.owner.userId,
    reason: parsed.data.note,
    description: `Excused the strike for ${strike?.booking.reference ?? 'a booking'}`,
  })

  return NextResponse.json({ success: true })
}
