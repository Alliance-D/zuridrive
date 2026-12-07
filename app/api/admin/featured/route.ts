/**
 * /api/admin/featured — featuring settings and order
 *
 * PATCH  { featuredInSearch?, featuredHomeRow?, featuredFromPlans?, featuredMax? }
 * POST   { carId, direction: "up" | "down" }   move a featured car one place
 *
 * Picking and unpicking a car goes through /api/admin/cars/[id] (feature /
 * unfeature), the same switch Fleet uses. Fleet Manager or Super Admin.
 * Every change is in the audit log, and re-derives the featured set.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { requireModuleAccess } from '@/lib/api-guard'
import { logAdminAction } from '@/lib/admin-logger'
import { getPlatformSettings, SETTINGS_ID } from '@/lib/platform-settings'
import { moveFeatured, syncFeatured } from '@/lib/featured'

async function authorise(): Promise<{ userId: string } | NextResponse> {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401 })
  }
  if (!(await requireModuleAccess(session.user.id, 'FLEET_MANAGER'))) {
    return NextResponse.json({ error: "You don't have access to featured cars." }, { status: 403 })
  }
  return { userId: session.user.id }
}

const SettingsSchema = z
  .object({
    featuredInSearch: z.boolean(),
    featuredHomeRow: z.boolean(),
    featuredFromPlans: z.boolean(),
    featuredMax: z.number().int().min(1, 'Allow at least one featured car.').max(50, 'At most 50 featured cars.'),
  })
  .partial()

export async function PATCH(req: NextRequest) {
  const auth = await authorise()
  if (auth instanceof NextResponse) return auth

  const parsed = SettingsSchema.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the settings.' }, { status: 400 })
  }
  const next = parsed.data
  if (Object.keys(next).length === 0) {
    return NextResponse.json({ error: 'Nothing to change.' }, { status: 400 })
  }

  const current = await getPlatformSettings()
  const previous = Object.fromEntries(Object.keys(next).map((k) => [k, current[k as keyof typeof current]]))

  await prisma.platformSetting.upsert({
    where: { id: SETTINGS_ID },
    create: { id: SETTINGS_ID, ...next },
    update: next,
  })

  await logAdminAction({
    actorId: auth.userId,
    action: 'PLATFORM_SETTINGS_UPDATED',
    targetType: 'PlatformSetting',
    targetId: SETTINGS_ID,
    description: 'Changed featured car settings',
    metadata: { previous, next },
  })

  const result = await syncFeatured()
  return NextResponse.json({ success: true, featured: result.featured.length, overLimit: result.overLimit.length })
}

const MoveSchema = z.object({
  carId: z.string().min(1),
  direction: z.enum(['up', 'down']),
})

export async function POST(req: NextRequest) {
  const auth = await authorise()
  if (auth instanceof NextResponse) return auth

  const parsed = MoveSchema.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Choose a car and a direction.' }, { status: 400 })
  }

  const car = await prisma.car.findUnique({
    where: { id: parsed.data.carId },
    select: { make: true, model: true, year: true, featuredRank: true },
  })
  if (!car?.featuredRank) {
    return NextResponse.json({ error: "That car isn't featured." }, { status: 404 })
  }

  const moved = await moveFeatured(parsed.data.carId, parsed.data.direction)
  if (!moved) {
    return NextResponse.json({ error: "It's already at the end of the list." }, { status: 409 })
  }

  await logAdminAction({
    actorId: auth.userId,
    action: 'CAR_FEATURED',
    targetType: 'Car',
    targetId: parsed.data.carId,
    description: `Moved ${car.year} ${car.make} ${car.model} ${parsed.data.direction} in the featured order`,
    metadata: {
      previous: { position: car.featuredRank },
      next: { position: car.featuredRank + (parsed.data.direction === 'up' ? -1 : 1) },
    },
  })

  return NextResponse.json({ success: true })
}
