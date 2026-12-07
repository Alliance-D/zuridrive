/**
 * POST /api/admin/view-as/act  { reason }
 *
 * The second confirmation: lets the admin who is viewing an account make
 * changes in it, within lib/view-as-rules.ts. The browser then refreshes its
 * session so the new mode reaches middleware. Logged with the reason.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { canViewAs, startActing, ViewAsError } from '@/lib/view-as'

const Input = z.object({
  reason: z.string().trim().min(10, 'Say what you need to change, in a sentence.').max(500),
})

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const view = session?.viewAs
  if (!view) return NextResponse.json({ error: "You aren't viewing anyone." }, { status: 409 })
  if (!(await canViewAs(view.adminId))) {
    return NextResponse.json({ error: "You don't have permission to view as users." }, { status: 403 })
  }
  const parsed = Input.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the form.' }, { status: 400 })
  }
  try {
    await startActing({ sessionId: view.sessionId, adminId: view.adminId, reason: parsed.data.reason })
    return NextResponse.json({ success: true, sessionId: view.sessionId })
  } catch (error) {
    if (error instanceof ViewAsError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('[POST /api/admin/view-as/act]', error)
    return NextResponse.json({ error: "That didn't work. Please try again." }, { status: 500 })
  }
}
