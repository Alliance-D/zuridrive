/**
 * app/api/auth/signup/route.ts
 *
 * POST /api/auth/signup — create a client account with phone + password.
 *
 * The account is created with phoneVerifiedAt = null and signed in. When SMS
 * is set up, the sign-up form then asks for a code sent to the number
 * (POST /api/me/phone), which proves the number is theirs and has no typo.
 * Without an SMS provider no code can be sent and accounts are trusted, which
 * is what lets the platform launch before the RURA sender-ID process completes.
 */

import { NextRequest, NextResponse } from 'next/server'
import { localeFromRequest } from '@/lib/locale-cookie'
import { prisma } from '@/lib/db'
import { normalizeRwandaPhone } from '@/lib/phone'
import { hashPassword } from '@/lib/auth'
import { passwordSchema } from '@/lib/password-policy'
import { phoneVerificationEnforced } from '@/lib/phone-verification'
import { rateLimit, clientIp, rateLimitHeaders } from '@/lib/rate-limit'
import { z } from 'zod'
import { TERMS_VERSION } from '@/lib/legal'
import { joinWithReferral } from '@/lib/referrals'

const SignupSchema = z.object({
  phone: z.string().min(9).max(20),
  name: z.string().min(2).max(100),
  password: passwordSchema,
  email: z.string().email().optional(),
  /** A friend's invite code, from their link or typed in. */
  referralCode: z.string().max(40).optional(),
  acceptTerms: z.literal(true, {
    errorMap: () => ({ message: 'Please agree to the terms and privacy policy.' }),
  }),
})

export async function POST(req: NextRequest) {
  try {
    // Each account is followed by an SMS code, so bulk signups cost real money.
    // Five per address per hour is generous for a household sharing a
    // connection and useless for scripted abuse.
    const limit = await rateLimit(`signup:${clientIp(req)}`, 5, 60 * 60 * 1000, { failClosed: true })
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many accounts created from here. Please try again later.' },
        { status: 429, headers: rateLimitHeaders(limit) },
      )
    }

    const parsed = SignupSchema.safeParse(await req.json())

    if (!parsed.success) {
      return NextResponse.json(
        {
          // The specific rule that failed, so "too easy to guess" does not
          // arrive disguised as "too short".
          error:
            parsed.error.issues[0]?.message ??
            'Please check your name, phone number and password.',
          fields: parsed.error.flatten().fieldErrors,
        },
        { status: 400 },
      )
    }

    const phone = normalizeRwandaPhone(parsed.data.phone)
    if (!phone) {
      return NextResponse.json(
        { error: 'Please enter a valid Rwandan phone number, e.g. 078 123 4567.' },
        { status: 400 },
      )
    }

    const existing = await prisma.user.findUnique({
      where: { phone },
      select: { id: true, passwordHash: true },
    })

    if (existing) {
      // An account already on this number. If it has no password yet we say
      // so rather than refusing flatly, because the person is probably the
      // legitimate owner and needs a route forward.
      return NextResponse.json(
        {
          error: existing.passwordHash
            ? 'An account already exists on that number. Try signing in instead.'
            : 'An account already exists on that number. Use "Forgot password?" on the sign-in page to set a password.',
        },
        { status: 409 },
      )
    }

    const user = await prisma.user.create({
      data: {
        phone,
        name: parsed.data.name.trim(),
        email: parsed.data.email?.toLowerCase().trim() ?? null,
        passwordHash: await hashPassword(parsed.data.password),
        role: 'CLIENT',
        termsVersion: TERMS_VERSION,
        termsAcceptedAt: new Date(),
        locale: localeFromRequest(req),
        // Unverified until they prove the number. Not a barrier to signing in.
        phoneVerifiedAt: null,
      },
      select: { id: true, phone: true, name: true },
    })

    // Welcome credit for joining with a friend's invite. Never fails signup.
    await joinWithReferral({ code: parsed.data.referralCode, refereeId: user.id, kind: 'RENTER' })

    // The sign-up form confirms the number next, when SMS is set up.
    return NextResponse.json(
      { success: true, user, verifyPhone: phoneVerificationEnforced() },
      { status: 201 },
    )
  } catch (error) {
    console.error('[POST /api/auth/signup]', error)
    return NextResponse.json(
      { error: 'We couldn’t create your account. Please try again.' },
      { status: 500 },
    )
  }
}
