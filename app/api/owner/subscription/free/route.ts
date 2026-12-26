/**
 * POST /api/owner/subscription/free — an owner chooses the Free plan.
 *
 * Free is not a SubscriptionPlan row: it is what an owner without an active
 * plan already gets (the admin's "free-tier listing allowance", standard
 * placement, the default booking fee). Choosing it only records the choice,
 * so the setup checklist's plan step is done. Nothing is charged and no
 * entitlement changes. An owner with an active paid plan keeps it; they drop
 * to Free on their own when it ends.
 */
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'

export async function POST() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401 })
  }

  const profile = await prisma.carOwnerProfile.findUnique({
    where: { userId: session.user.id },
    select: { id: true, freePlanChosenAt: true },
  })
  if (!profile) {
    return NextResponse.json({ error: 'Finish setting up your owner account first.' }, { status: 403 })
  }

  const active = await prisma.ownerSubscription.findFirst({
    where: { ownerId: profile.id, status: { in: ['ACTIVE', 'TRIAL'] } },
    select: { id: true },
  })
  if (active) {
    return NextResponse.json(
      { error: 'You already have a paid plan. You move to Free automatically when it ends.', code: 'PAID_PLAN_ACTIVE' },
      { status: 409 },
    )
  }

  if (!profile.freePlanChosenAt) {
    await prisma.carOwnerProfile.update({
      where: { id: profile.id },
      data: { freePlanChosenAt: new Date() },
    })
  }

  return NextResponse.json({ success: true })
}
