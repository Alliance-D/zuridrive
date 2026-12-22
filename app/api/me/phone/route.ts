// =============================================================================
// ZuriDrive — POST /api/me/phone
// Confirming the account's phone number, or switching to a new one.
//
//   { action: "send" }                 text a code to the account's number
//   { action: "send", phone: "07..." } switch number: check nobody else has
//                                      it, then text a code to the new one
//   { action: "verify", code }         the code came back: the number is
//                                      proven, and a new one replaces the old
//
// The number is how a forgotten password is reset, so a new one only takes
// effect once a code sent to it comes back: that catches typos and stops
// anyone putting down a number that isn't theirs. Without an SMS provider no
// code can be sent, so a new number is only checked for being free.
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkOtpForUser, consumeOtp, issueOtp } from "@/lib/otp";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { normalizeRwandaPhone } from "@/lib/phone";
import { phoneVerificationEnforced } from "@/lib/phone-verification";
import { z } from "zod";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("send"), phone: z.string().max(20).optional() }),
  z.object({ action: z.literal("verify"), code: z.string().regex(/^\d{6}$/) }),
]);

const TAKEN = "That number is already used by another ZuriDrive account.";

async function takenByAnother(phone: string, userId: string) {
  const other = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
  return !!other && other.id !== userId;
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    }
    const userId = session.user.id;

    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please enter the 6-digit code from your SMS.", code: "CODE_FORMAT" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, phone: true, pendingPhone: true, phoneVerifiedAt: true, otpLockedUntil: true },
    });
    if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

    // ── Send a code ─────────────────────────────────────────────────────────
    if (parsed.data.action === "send") {
      let target: string | null = null;

      if (parsed.data.phone) {
        target = normalizeRwandaPhone(parsed.data.phone);
        if (!target) {
          return NextResponse.json(
            { error: "Please enter a valid Rwandan phone number.", code: "INVALID_PHONE" },
            { status: 400 }
          );
        }
        if (target === user.phone) {
          return NextResponse.json(
            { error: "That is already your number.", code: "SAME_NUMBER" },
            { status: 400 }
          );
        }
        if (await takenByAnother(target, userId)) {
          return NextResponse.json({ error: TAKEN, code: "TAKEN" }, { status: 409 });
        }

        // No way to send a code: the number changes now.
        if (!phoneVerificationEnforced()) {
          await prisma.user.update({
            where: { id: userId },
            data: { phone: target, pendingPhone: null, phoneVerifiedAt: null },
          });
          return NextResponse.json({ success: true, changed: true, phone: target });
        }
      } else if (user.phoneVerifiedAt || !phoneVerificationEnforced()) {
        return NextResponse.json({ success: true, alreadyVerified: true });
      }

      const limit = await rateLimit(`phone-code:${userId}`, 5, 15 * 60 * 1000, {
        failClosed: true,
      });
      if (!limit.allowed) {
        return NextResponse.json(
          { error: "Too many codes. Please wait 15 minutes and try again.", code: "TOO_MANY_CODES" },
          { status: 429 }
        );
      }

      await prisma.user.update({
        where: { id: userId },
        data: { pendingPhone: target },
      });

      const issued = await issueOtp(user, {
        ip: clientIp(req),
        to: target ?? undefined,
      });
      if (!issued.ok) {
        const error =
          issued.reason === "LOCKED"
            ? `Too many incorrect codes. Please try again in ${issued.minutesLeft} minute(s).`
            : issued.reason === "TOO_MANY"
              ? "Too many codes. Please wait a while and try again."
              : "We couldn't send a code to that number. Please check it and try again.";
        return NextResponse.json(
          {
            error,
            code: issued.reason === "LOCKED" ? "LOCKED" : issued.reason === "TOO_MANY" ? "TOO_MANY_CODES" : "SEND_FAILED",
            params: issued.reason === "LOCKED" ? { minutes: issued.minutesLeft } : {},
          },
          { status: issued.reason === "SMS_FAILED" ? 503 : 429 }
        );
      }

      return NextResponse.json({
        success: true,
        codeSent: true,
        phone: target ?? user.phone,
        ...(process.env.NODE_ENV === "development" && { devOtp: issued.code }),
      });
    }

    // ── Check the code ──────────────────────────────────────────────────────
    const result = await checkOtpForUser(userId, parsed.data.code);
    if (!result.ok) {
      const error =
        result.reason === "LOCKED" || result.reason === "TOO_MANY"
          ? `Too many incorrect codes. Please try again in ${result.minutesLeft ?? 15} minute(s).`
          : result.reason === "EXPIRED"
            ? "This code has expired. Please ask for a new one."
            : `Incorrect code.${result.attemptsLeft ? ` ${result.attemptsLeft} attempt(s) remaining.` : ""}`;
      const code =
        result.reason === "LOCKED" || result.reason === "TOO_MANY"
          ? "LOCKED"
          : result.reason === "EXPIRED"
            ? "EXPIRED"
            : result.attemptsLeft
              ? "INCORRECT_LEFT"
              : "INCORRECT";
      return NextResponse.json(
        { error, code, params: { minutes: result.minutesLeft ?? 15, count: result.attemptsLeft ?? 0 } },
        { status: result.reason === "INVALID" || result.reason === "EXPIRED" ? 401 : 429 }
      );
    }

    await consumeOtp(userId);

    const now = new Date();
    if (user.pendingPhone) {
      // Taken in the meantime: refuse rather than let the database error.
      if (await takenByAnother(user.pendingPhone, userId)) {
        await prisma.user.update({ where: { id: userId }, data: { pendingPhone: null } });
        return NextResponse.json({ error: TAKEN, code: "TAKEN" }, { status: 409 });
      }
      await prisma.user.update({
        where: { id: userId },
        data: { phone: user.pendingPhone, pendingPhone: null, phoneVerifiedAt: now },
      });
      return NextResponse.json({ success: true, changed: true, phone: user.pendingPhone });
    }

    await prisma.user.update({ where: { id: userId }, data: { phoneVerifiedAt: now } });
    return NextResponse.json({ success: true, verified: true, phone: user.phone });
  } catch (error) {
    console.error("[POST /api/me/phone]", error);
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}
