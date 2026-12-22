// =============================================================================
// ZuriDrive — POST /api/auth/otp
// Sends a code for resetting a forgotten password.
//
// The code is then used, with the new password, at /api/auth/reset-password.
// There is no signing in by code: codes exist only to prove a phone, at
// signup, when changing number, and here.
//
// Security:
//   - Never reveals whether a phone number is registered: an unknown number
//     gets the same answer as a known one, and nothing is sent
//   - Max 5 codes per account per 15 minutes, plus per-address and site-wide
//     caps (lib/otp.ts)
//   - Codes expire after OTP_EXPIRY_MINUTES (default 5)
//   - Wrong guesses lock the account; a new code does not lift the lock
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { issueOtp } from "@/lib/otp";
import { clientIp } from "@/lib/rate-limit";
import { normalizeRwandaPhone } from "@/lib/phone";
import { z } from "zod";

const requestSchema = z.object({
  phone: z
    .string()
    .min(10)
    .max(15)
    .regex(/^\+?[0-9]+$/, "Invalid phone number format"),
});

const RATE_LIMIT_MAX = 5; // Max codes per account per window
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

/**
 * Per-account send limit, held on the User row so every serverless instance
 * shares it. Every send past the limit is an SMS we pay for.
 */
async function withinSendLimit(userId: string): Promise<boolean> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - RATE_LIMIT_WINDOW_MS);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { otpSendCount: true, otpWindowStartedAt: true },
  });

  if (!user) return false;

  // Window expired (or never started) — begin a fresh one.
  if (!user.otpWindowStartedAt || user.otpWindowStartedAt < windowStart) {
    await prisma.user.update({
      where: { id: userId },
      data: { otpSendCount: 1, otpWindowStartedAt: now },
    });
    return true;
  }

  if (user.otpSendCount >= RATE_LIMIT_MAX) return false;

  // Counted in the condition, so two simultaneous requests cannot both pass.
  const counted = await prisma.user.updateMany({
    where: { id: userId, otpSendCount: { lt: RATE_LIMIT_MAX } },
    data: { otpSendCount: { increment: 1 } },
  });
  return counted.count === 1;
}

export async function POST(req: NextRequest) {
  try {
    const parsed = requestSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID_INPUT", message: "Please enter a valid phone number." },
        { status: 400 }
      );
    }

    const phone = normalizeRwandaPhone(parsed.data.phone);
    if (!phone) {
      return NextResponse.json(
        {
          error: "INVALID_PHONE",
          message: "Please enter a valid Rwandan phone number (e.g. 078 123 4567).",
        },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({ where: { phone } });

    // Unknown number: answer as if a code went out, and send nothing.
    if (!user) return NextResponse.json({ success: true });

    if (!(await withinSendLimit(user.id))) {
      return NextResponse.json(
        {
          error: "RATE_LIMITED",
          message: "Too many code requests. Please wait 15 minutes before trying again.",
        },
        { status: 429 }
      );
    }

    const issued = await issueOtp(user, { ip: clientIp(req) });

    if (!issued.ok && issued.reason === "LOCKED") {
      return NextResponse.json(
        {
          error: "OTP_LOCKED",
          message: `Too many incorrect codes. Please try again in ${issued.minutesLeft} minute(s).`,
        },
        { status: 429 }
      );
    }
    if (!issued.ok && issued.reason === "TOO_MANY") {
      return NextResponse.json(
        {
          error: "RATE_LIMITED",
          message: "Too many code requests. Please wait a while before trying again.",
        },
        { status: 429 }
      );
    }
    if (!issued.ok) {
      return NextResponse.json(
        {
          error: "SMS_FAILED",
          message:
            "We couldn't send the code. Please check your number and try again.",
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      success: true,
      // In development only — shows the code for testing without a real SIM.
      ...(process.env.NODE_ENV === "development" && { devOtp: issued.code }),
    });
  } catch (error) {
    console.error("[OTP] Unexpected error:", error);
    return NextResponse.json(
      {
        error: "SERVER_ERROR",
        message: "Something went wrong. Please try again in a moment.",
      },
      { status: 500 }
    );
  }
}
