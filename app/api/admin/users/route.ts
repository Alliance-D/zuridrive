/**
 * POST /api/admin/users — a Super Admin creates an owner account.
 *
 * For owners who can't or won't sign up alone: a fleet signed up in person,
 * someone not comfortable with the form. The admin enters the name, phone and
 * whether it's a person or a business; the account gets a temporary password,
 * shown to the admin once and never stored, to hand over by phone or in
 * person. At first sign-in the owner must choose their own password and accept
 * the terms (app/[locale]/change-password), then lands on the setup checklist.
 *
 * Recorded in the audit log. Never mentioned on public pages.
 */
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions, hashPassword } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { logAdminAction } from '@/lib/admin-logger'
import { normalizePhone } from '@/lib/phone'
import { temporaryPassword } from '@/lib/password-policy'

const CreateOwnerSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter the owner\'s full name.').max(100),
    phone: z.string().trim().min(9).max(20),
    email: z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((v) => (v ? v.toLowerCase() : null))
      .refine((v) => v === null || z.string().email().safeParse(v).success, 'That email address doesn\'t look right.'),
    ownerType: z.enum(['INDIVIDUAL', 'COMPANY']),
    businessName: z
      .string()
      .trim()
      .max(120)
      .optional()
      .transform((v) => (v ? v : null)),
  })
  .refine((d) => d.ownerType !== 'COMPANY' || (d.businessName ?? '').length >= 2, {
    message: 'Enter the business name.',
    path: ['businessName'],
  })

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorised.' }, { status: 401 })
  }

  const actor = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, isSuspended: true },
  })
  if (!actor || actor.isSuspended || actor.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'Only a Super Admin can create owner accounts.' }, { status: 403 })
  }

  const parsed = CreateOwnerSchema.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return NextResponse.json(
      { error: issue?.message ?? 'Please check the details.', field: issue?.path[0] },
      { status: 400 },
    )
  }
  const { name, email, ownerType, businessName } = parsed.data

  const phone = normalizePhone(parsed.data.phone, 'RW')
  if (!phone) {
    return NextResponse.json(
      { error: 'Enter a valid Rwandan phone number.', code: 'INVALID_PHONE', field: 'phone' },
      { status: 400 },
    )
  }

  const [phoneTaken, emailTaken] = await Promise.all([
    prisma.user.findFirst({ where: { OR: [{ phone }, { pendingPhone: phone }] }, select: { id: true } }),
    email ? prisma.user.findUnique({ where: { email }, select: { id: true } }) : null,
  ])
  if (phoneTaken) {
    return NextResponse.json(
      { error: 'This phone number already has an account.', code: 'PHONE_TAKEN', field: 'phone', userId: phoneTaken.id },
      { status: 409 },
    )
  }
  if (emailTaken) {
    return NextResponse.json(
      { error: 'This email is already used by another account.', code: 'EMAIL_TAKEN', field: 'email' },
      { status: 409 },
    )
  }

  const password = temporaryPassword()
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name,
        phone,
        email,
        role: 'OWNER',
        passwordHash: await hashPassword(password),
        // They choose their own, and accept the terms, at first sign-in.
        mustChangePassword: true,
      },
      select: { id: true },
    })
    await tx.carOwnerProfile.create({
      data: {
        userId: created.id,
        onboardingStep: 1,
        isOnboardingComplete: false,
        ownerType,
        businessName: ownerType === 'COMPANY' ? businessName : null,
      },
    })
    return created
  })

  await logAdminAction({
    actorId: session.user.id,
    action: 'OWNER_ACCOUNT_CREATED',
    targetType: 'User',
    targetId: user.id,
    targetUserId: user.id,
    description: `Created an owner account for ${ownerType === 'COMPANY' && businessName ? `${businessName} (${name})` : name}`,
    metadata: { ownerType },
  })

  // Returned this once and never stored: only the hash is kept.
  return NextResponse.json({ success: true, userId: user.id, temporaryPassword: password })
}
