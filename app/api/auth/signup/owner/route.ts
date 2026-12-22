// =============================================================================
// ZuriDrive — POST /api/auth/signup/owner
// Creates a new Car Owner account
// Flow: phone, name and password → account created with OWNER role → the
// sign-up form signs them in and, when SMS is set up, confirms the number
// with a code (POST /api/me/phone)
// Owner is created with a blank CarOwnerProfile and directed to onboarding
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientIp, rateLimit, rateLimitHeaders } from "@/lib/rate-limit";
import { hashPassword } from "@/lib/auth";
import { passwordSchema } from "@/lib/password-policy";
import { phoneVerificationEnforced } from "@/lib/phone-verification";
import { localeFromRequest } from "@/lib/locale-cookie";
import { z } from "zod";
import { TERMS_VERSION } from "@/lib/legal";
import { joinWithReferral } from "@/lib/referrals";

const ownerSignupSchema = z.object({
  phone: z
    .string()
    .min(10)
    .max(15)
    .regex(/^\+?[0-9\s\-()]+$/, "Invalid phone number"),
  name: z.string().min(2).max(100),
  // Owners sign in with a password like everyone else.
  password: passwordSchema,
  email: z.string().email().optional(),
  // Declared at signup so the first listing already carries the right byline.
  // Everything else about the business (registration number, TIN) is asked for
  // later in the profile — signup stays short.
  ownerType: z.enum(['INDIVIDUAL', 'COMPANY']).optional(),
  businessName: z.string().max(150).optional(),
  /** A friend's invite code, from their link or typed in. */
  referralCode: z.string().max(40).optional(),
  acceptTerms: z.literal(true, {
    errorMap: () => ({ message: 'Please agree to the terms and privacy policy.' }),
  }),
}).refine(
  (d) => d.ownerType !== 'COMPANY' || (d.businessName ?? '').trim().length >= 2,
  { message: 'Enter the business name renters will see.', path: ['businessName'] },
);

export async function POST(req: NextRequest) {
  try {
    // Every owner signup creates an account and texts a code, so it gets the
    // same per-address allowance as the renter signup, under the same key.
    const limit = await rateLimit(`signup:${clientIp(req)}`, 5, 60 * 60 * 1000, {
      failClosed: true,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: "RATE_LIMITED",
          message: "Too many accounts created from here. Please try again later.",
        },
        { status: 429, headers: rateLimitHeaders(limit) }
      );
    }

    const body = await req.json();
    const parsed = ownerSignupSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "INVALID_INPUT",
          message: "Please fill in all required fields correctly.",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { phone, name, email } = parsed.data;

    // Normalize phone
    const normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) {
      return NextResponse.json(
        {
          error: "INVALID_PHONE",
          message: "Please enter a valid Rwandan phone number.",
        },
        { status: 400 }
      );
    }

    // Check if phone already registered
    const existingUser = await prisma.user.findUnique({
      where: { phone: normalizedPhone },
    });

    if (existingUser) {
      return NextResponse.json(
        {
          error: "PHONE_EXISTS",
          message:
            "This phone number is already registered. Please log in instead.",
        },
        { status: 409 }
      );
    }

    // Check email uniqueness if provided
    if (email) {
      const existingEmail = await prisma.user.findUnique({
        where: { email: email.toLowerCase() },
      });
      if (existingEmail) {
        return NextResponse.json(
          {
            error: "EMAIL_EXISTS",
            message: "This email is already in use. Please use a different email.",
          },
          { status: 409 }
        );
      }
    }

    // Create owner user + profile in a transaction
    const user = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          phone: normalizedPhone,
          name,
          email: email?.toLowerCase() ?? null,
          passwordHash: await hashPassword(parsed.data.password),
          role: "OWNER",
          termsVersion: TERMS_VERSION,
          termsAcceptedAt: new Date(),
          locale: localeFromRequest(req),
        },
      });

      // Create blank CarOwnerProfile — filled during onboarding
      await tx.carOwnerProfile.create({
        data: {
          userId: newUser.id,
          onboardingStep: 1,
          isOnboardingComplete: false,
          ownerType: parsed.data.ownerType ?? 'INDIVIDUAL',
          businessName:
            parsed.data.ownerType === 'COMPANY'
              ? (parsed.data.businessName?.trim() ?? null)
              : null,
        },
      });

      return newUser;
    });

    // The person who invited them gets free plan months once this owner
    // finishes a first booking. Never fails signup.
    await joinWithReferral({ code: parsed.data.referralCode, refereeId: user.id, kind: "OWNER" });

    return NextResponse.json({
      success: true,
      userId: user.id,
      verifyPhone: phoneVerificationEnforced(),
    });
  } catch (error) {
    console.error("[OwnerSignup] Error:", error);
    return NextResponse.json(
      {
        error: "SERVER_ERROR",
        message: "Something went wrong. Please try again.",
      },
      { status: 500 }
    );
  }
}

function normalizePhone(phone: string): string | null {
  const cleaned = phone.replace(/[\s\-()]/g, "");
  if (/^\+250[0-9]{9}$/.test(cleaned)) return cleaned;
  if (/^250[0-9]{9}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0[0-9]{9}$/.test(cleaned)) return `+250${cleaned.slice(1)}`;
  return null;
}
