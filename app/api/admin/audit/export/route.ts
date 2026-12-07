/**
 * GET /api/admin/audit/export?cat=money — the audit log as CSV
 *
 * Super Admin only. Everything in the chosen category (or all of it), newest
 * first, with times in Kigali time. Cells are made safe to open in a
 * spreadsheet (see csvCell in lib/audit-log).
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { requireRole } from '@/lib/api-guard'
import { TIME_ZONE } from '@/lib/booking/weekdays'
import { AUDIT_CATEGORIES, actionsIn, beforeAfter, categoryOf, toCsv, type AuditCategory } from '@/lib/audit-log'

/** Enough for years of activity; a guard against an accidental huge export. */
const MAX_ROWS = 50_000

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401 })
  }
  if (!(await requireRole(session.user.id, ['SUPER_ADMIN']))) {
    return NextResponse.json({ error: 'Only a super admin can export the audit log.' }, { status: 403 })
  }

  const raw = req.nextUrl.searchParams.get('cat') ?? ''
  const cat = (AUDIT_CATEGORIES as readonly string[]).includes(raw) ? (raw as AuditCategory) : null

  const entries = await prisma.adminAction.findMany({
    where: cat ? { actionType: { in: actionsIn(cat) } } : {},
    include: { actor: { select: { name: true, email: true, role: true } } },
    orderBy: { createdAt: 'desc' },
    take: MAX_ROWS,
  })

  const stamp = new Intl.DateTimeFormat('sv-SE', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  })
  const csv = toCsv(
    ['When (Kigali)', 'Who', 'Role', 'Category', 'Action', 'What changed', 'Reason', 'Before → after', 'Target', 'Target id'],
    entries.map((a) => [
      stamp.format(a.createdAt),
      a.actor.name ?? a.actor.email ?? '',
      a.actor.role === 'SUPER_ADMIN' ? 'Super admin' : 'Sub-admin',
      categoryOf(a.actionType),
      a.actionType,
      a.description,
      a.reason,
      beforeAfter(a.metadata),
      a.targetModel,
      a.targetId,
    ]),
  )

  const day = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date())
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="zuridrive-audit-log${cat ? `-${cat}` : ''}-${day}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
