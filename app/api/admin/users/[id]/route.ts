/**
 * app/api/admin/users/[id]/route.ts
 *
 * POST /api/admin/users/[id] — User Manager actions.
 *
 *   suspend / unsuspend  — block or restore sign-in
 *   verify / unverify    — identity verification flag
 *   delete               — anonymise the account (see below)
 *   reset_password       — Super Admin only: a temporary password, for when
 *                          someone can't receive the reset code. Shown once
 *                          to the admin, changed at the next sign-in.
 *
 * "Delete" never removes the row — see lib/account-erasure.ts, which this
 * shares with people closing their own account.
 *
 * Admin accounts are managed at /admin/team, not here — this endpoint refuses
 * to touch them so User Manager can't be used to escalate.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { requireModuleAccess } from '@/lib/api-guard'
import { logAdminAction } from '@/lib/admin-logger'
import { sendSms } from '@/lib/sms'
import { NotificationType } from '@prisma/client'
import { eraseAccount, openObligations } from '@/lib/account-erasure'
import { z } from 'zod'
import { hashPassword } from '@/lib/auth'
import { temporaryPassword } from '@/lib/password-policy'

const ActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('suspend'), reason: z.string().min(10).max(500) }),
  z.object({ action: z.literal('unsuspend') }),
  z.object({ action: z.literal('verify') }),
  z.object({ action: z.literal('unverify') }),
  z.object({ action: z.literal('delete'), reason: z.string().min(10).max(500) }),
  z.object({ action: z.literal('reset_password'), reason: z.string().min(10).max(500) }),
])

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorised.' }, { status: 401 })
    }

    const hasAccess = await requireModuleAccess(session.user.id, 'USER_MANAGER')
    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied.' }, { status: 403 })
    }

    if (session.user.id === params.id) {
      return NextResponse.json(
        { error: 'You can’t action your own account.' },
        { status: 400 },
      )
    }

    const parsed = ActionSchema.safeParse(await req.json())
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request — a reason of at least 10 characters is required.' },
        { status: 400 },
      )
    }

    const user = await prisma.user.findUnique({
      where: { id: params.id },
      select: {
        id: true,
        name: true,
        phone: true,
        role: true,
        isSuspended: true,
      },
    })

    if (!user) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 })
    }

    // Admin accounts are managed at /admin/team by a Super Admin.
    if (user.role === 'SUPER_ADMIN' || user.role === 'SUB_ADMIN') {
      return NextResponse.json(
        { error: 'Admin accounts are managed from the Team page.' },
        { status: 403 },
      )
    }

    const { action } = parsed.data
    const name = user.name ?? user.phone

    // ── TEMPORARY PASSWORD ─────────────────────────────────────────────────
    // For emergencies only: the reset code by SMS is the normal way back in.
    if (action === 'reset_password') {
      const actor = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { role: true, isSuspended: true },
      })
      if (!actor || actor.isSuspended || actor.role !== 'SUPER_ADMIN') {
        return NextResponse.json(
          { error: 'Only a Super Admin can issue a temporary password.' },
          { status: 403 },
        )
      }

      const password = temporaryPassword()
      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: await hashPassword(password),
          // They choose their own at the next sign-in.
          mustChangePassword: true,
          // Signed out everywhere, at once.
          sessionsValidFrom: new Date(),
          otpCode: null,
          otpExpiresAt: null,
          otpAttempts: 0,
          otpLockedUntil: null,
        },
      })
      if (user.phone) {
        await prisma.rateLimit.deleteMany({ where: { key: `login:${user.phone}` } }).catch(() => {})
      }

      await logAdminAction({
        actorId: session.user.id,
        action: 'USER_PASSWORD_RESET',
        targetType: 'User',
        targetId: user.id,
        targetUserId: user.id,
        reason: parsed.data.reason,
        description: `Issued a temporary password to ${name}`,
      })

      // Returned this once and never stored: only the hash is kept.
      return NextResponse.json({ success: true, temporaryPassword: password })
    }

    // ── SUSPEND ────────────────────────────────────────────────────────────
    if (action === 'suspend') {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          isSuspended: true,
          suspendedAt: new Date(),
          suspendedById: session.user.id,
          // Signed out everywhere, at once.
          sessionsValidFrom: new Date(),
        },
      })

      await logAdminAction({
        actorId: session.user.id,
        action: 'USER_SUSPENDED',
        targetType: 'User',
        targetId: user.id,
        targetUserId: user.id,
        reason: parsed.data.reason,
        description: `Suspended ${name}`,
      })

      if (user.phone) {
        await sendSms({
          to: user.phone,
          type: NotificationType.ADMIN_BROADCAST,
          userId: user.id,
          messageKey: 'accountSuspended',
          params: { reason: parsed.data.reason },
        })
      }

      return NextResponse.json({ success: true, isSuspended: true })
    }

    // ── UNSUSPEND ──────────────────────────────────────────────────────────
    if (action === 'unsuspend') {
      await prisma.user.update({
        where: { id: user.id },
        data: { isSuspended: false, suspendedAt: null, suspendedById: null },
      })

      await logAdminAction({
        actorId: session.user.id,
        action: 'USER_UNSUSPENDED',
        targetType: 'User',
        targetId: user.id,
        targetUserId: user.id,
        description: `Reinstated ${name}`,
      })

      return NextResponse.json({ success: true, isSuspended: false })
    }

    // ── VERIFY / UNVERIFY ──────────────────────────────────────────────────
    if (action === 'verify' || action === 'unverify') {
      const isVerified = action === 'verify'

      await prisma.user.update({
        where: { id: user.id },
        data: { isVerified },
      })

      await logAdminAction({
        actorId: session.user.id,
        action: 'USER_ROLE_CHANGED',
        targetType: 'User',
        targetId: user.id,
        targetUserId: user.id,
        description: `${isVerified ? 'Verified' : 'Removed verification from'} ${name}`,
      })

      return NextResponse.json({ success: true, isVerified })
    }

    // ── DELETE (anonymise) ─────────────────────────────────────────────────
    const { openBookings, pendingPayouts } = await openObligations(user.id)
    if (openBookings > 0) {
      return NextResponse.json(
        {
          error: `This account has ${openBookings} unfinished booking${
            openBookings === 1 ? '' : 's'
          }. Settle those first — closing the account now would strand money.`,
        },
        { status: 409 },
      )
    }
    if (pendingPayouts > 0) {
      return NextResponse.json(
        { error: 'This owner has a payout still to be paid. Pay or reject it first.' },
        { status: 409 },
      )
    }

    await eraseAccount(user.id, session.user.id)

    await logAdminAction({
      actorId: session.user.id,
      action: 'USER_DELETED',
      targetType: 'User',
      targetId: user.id,
      targetUserId: user.id,
      reason: parsed.data.reason,
      description: `Deleted (anonymised) account for ${name}`,
      metadata: { originalPhone: user.phone },
    })

    return NextResponse.json({ success: true, deleted: true })
  } catch (error) {
    console.error('[POST /api/admin/users/[id]]', error)
    return NextResponse.json(
      { error: 'Something went wrong. Please try again.' },
      { status: 500 },
    )
  }
}
