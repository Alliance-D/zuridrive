/**
 * POST /api/admin/view-as/end — stops viewing as someone. The browser then
 * calls update({ viewAs: null }) and goes back to the person's admin page.
 * Logged. Safe to call when the view has already ended.
 */

import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { endViewAs } from '@/lib/view-as'

export async function POST() {
  const session = await getServerSession(authOptions)
  const view = session?.viewAs
  if (!view) return NextResponse.json({ success: true, back: '/admin/users' })
  await endViewAs(view.sessionId, view.adminId, 'ended')
  return NextResponse.json({ success: true, back: `/admin/users/${session.user.id}` })
}
