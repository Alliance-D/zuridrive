// =============================================================================
// ZuriDrive — POST /api/auth/reset-password
// Sets a new password for someone who forgot theirs, using the code sent by
// /api/auth/otp.
//
// The code proves they hold the phone, so it also marks the number verified.
// Every existing session is ended, as with any password change, and the
// browser then signs in with the new password.
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkOtp, consumeOtp } from "@/lib/otp";
import { clientIp } from "@/lib/rate-limit";
import { normalizeRwandaPhone } from "@/lib/phone";
import { hashPassword } from "@/lib/auth";
import { passwordSchema } from "@/lib/password-policy";
import { z } from "zod";

const schema = z.object({
  phone: z.string().min(10).max(15),
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your SMS."),
  password: passwordSchema,
});

export async function POST(req: NextRequest) {
  try {
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Please check the form and try again." },
        { status: 400 }
      );
    }

    const phone = normalizeRwandaPhone(parsed.data.phone);
    if (!phone) {
      return NextResponse.json(
        { error: "Please enter a valid Rwandan phone number." },
        { status: 400 }
      );
    }

    const result = await checkOtp(phone, parsed.data.code, clientIp(req));
    if (!result.ok) {
      const error =
        result.reason === "LOCKED" || result.reason === "TOO_MANY"
          ? result.minutesLeft
            ? `Too many incorrect codes. Please try again in ${result.minutesLeft} minute(s).`
            : "Too many attempts. Please wait a while and try again."
          : result.reason === "EXPIRED"
            ? "This code has expired. Please ask for a new one."
            : `Incorrect code.${result.attemptsLeft ? ` ${result.attemptsLeft} attempt(s) remaining.` : ""}`;
      return NextResponse.json(
        { error, reason: result.reason },
        { status: result.reason === "LOCKED" || result.reason === "TOO_MANY" ? 429 : 401 }
      );
    }

    if (result.user.isSuspended) {
      return NextResponse.json(
        { error: "This account is suspended. Please contact support." },
        { status: 403 }
      );
    }

    await consumeOtp(result.user.id);
    await prisma.user.update({
      where: { id: result.user.id },
      data: {
        passwordHash: await hashPassword(parsed.data.password),
        // Whoever else was signed in on this account is signed out.
        sessionsValidFrom: new Date(),
        mustChangePassword: false,
        // The code went to this phone, so the number is proven.
        phoneVerifiedAt: result.user.phoneVerifiedAt ?? new Date(),
      },
    });
    // Failed password attempts from before the reset no longer count.
    await prisma.rateLimit.deleteMany({ where: { key: `login:${phone}` } }).catch(() => {});

    return NextResponse.json({ success: true, phone });
  } catch (error) {
    console.error("[POST /api/auth/reset-password]", error);
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}
