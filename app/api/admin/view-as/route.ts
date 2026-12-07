/**
 * POST /api/admin/view-as  { userId, reason }
 *
 * Starts viewing the site as a client or owner, view only, for 30 minutes
 * (lib/view-as.ts). The browser then calls next-auth's update({ viewAs }) with
 * the returned id. Super Admin, or a sub-admin with View as user. Logged.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { canViewAs, startViewAs, ViewAsError } from '@/lib/view-as'

const Input = z.object({
  userId: z.string().min(1),
  reason: z.string().trim().min(10, 'Say why, in a sentence: it goes in the audit log.').max(500),
})

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  // While already viewing someone, the real admin is on session.viewAs.
  const adminId = session?.viewAs?.adminId ?? session?.user?.id
  if (!adminId) return NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401 })
  if (!(await canViewAs(adminId))) {
    return NextResponse.json({ error: "You don't have permission to view as users." }, { status: 403 })
  }

  const parsed = Input.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the form.' }, { status: 400 })
  }

  try {
    const view = await startViewAs({ adminId, targetId: parsed.data.userId, reason: parsed.data.reason })
    const target = await prisma.user.findUniqueOrThrow({ where: { id: view.targetId }, select: { role: true } })
    return NextResponse.json({
      sessionId: view.id,
      expiresAt: view.expiresAt.toISOString(),
      home: target.role === 'OWNER' ? '/owner/dashboard' : '/dashboard',
    })
  } catch (error) {
    if (error instanceof ViewAsError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('[POST /api/admin/view-as]', error)
    return NextResponse.json({ error: "That didn't work. Please try again." }, { status: 500 })
  }
}
