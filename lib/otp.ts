/**
 * lib/otp.ts — issuing and checking one-time sign-in codes.
 *
 * A six-digit code is a million possibilities, which is only safe while the
 * number of guesses stays tiny. Three things used to let guesses through:
 *
 *   1. Asking for a new code reset the wrong-guess counter and lifted the
 *      lockout, so an attacker got three fresh guesses per code requested.
 *   2. The counter was read, then written, so guesses sent all at once each
 *      saw the same count and none of them tripped the lockout.
 *   3. The code was kept even when the text failed to send, so it could be
 *      guessed at while nobody was receiving it.
 *
 * Every check now reserves its attempt in one database statement before the
 * code is compared, the counter survives new codes, and a second, hourly cap
 * locks the account for an hour whatever the per-code counter says.
 *
 * Codes are used for three things only: confirming a number at signup,
 * confirming a new number, and resetting a forgotten password. There is no
 * signing in by code.
 */

import { timingSafeEqual } from "crypto";
import type { User } from "@prisma/client";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { generateOtp, sendOtpSms } from "@/lib/sms";

const MAX_ATTEMPTS = () => parseInt(process.env.OTP_MAX_ATTEMPTS ?? "3");
const LOCKOUT_MINUTES = () => parseInt(process.env.OTP_LOCKOUT_MINUTES ?? "15");
const EXPIRY_MINUTES = () => parseInt(process.env.OTP_EXPIRY_MINUTES ?? "5");

/** Wrong codes allowed per account per hour, across every code sent. */
export const OTP_HOURLY_FAILURES = 10;
const HOUR_MS = 60 * 60 * 1000;

/** Code checks allowed from one address per 15 minutes, across all accounts. */
const CHECKS_PER_ADDRESS = 30;
/** Codes sent at one address's request per hour, across all numbers. */
const SENDS_PER_ADDRESS = 10;
/** Codes sent site-wide per day: the most an attacker can cost in texts. */
const DAILY_SEND_CAP = () => parseInt(process.env.OTP_DAILY_SEND_CAP ?? "1000");

export type OtpCheck =
  | { ok: true; user: User }
  | {
      ok: false;
      reason: "INVALID" | "EXPIRED" | "LOCKED" | "TOO_MANY";
      attemptsLeft?: number;
      minutesLeft?: number;
    };

function minutesUntil(d: Date) {
  return Math.max(1, Math.ceil((d.getTime() - Date.now()) / 60000));
}

function sameCode(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Check a code for a phone number. A correct code is left in place (the
 * sign-in provider consumes it with consumeOtp), but its wrong guesses are
 * forgiven, since the person has now proved they hold it.
 */
export async function checkOtp(
  phone: string,
  code: string,
  ip?: string | null,
): Promise<OtpCheck> {
  if (ip) {
    const fromHere = await rateLimit(`otp-check:${ip}`, CHECKS_PER_ADDRESS, 15 * 60 * 1000, {
      failClosed: true,
    });
    if (!fromHere.allowed) return { ok: false, reason: "TOO_MANY" };
  }

  const user = await prisma.user.findUnique({ where: { phone } });
  // The same answer as an account with no live code, so this cannot tell
  // anyone whether a number has an account.
  if (!user) return { ok: false, reason: "EXPIRED" };
  return checkCode(user, code);
}

/** The same check for a signed-in user, e.g. confirming a new number. */
export async function checkOtpForUser(userId: string, code: string): Promise<OtpCheck> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { ok: false, reason: "EXPIRED" };
  return checkCode(user, code);
}

async function checkCode(user: User, code: string): Promise<OtpCheck> {
  const now = new Date();
  if (user.otpLockedUntil && user.otpLockedUntil > now) {
    return { ok: false, reason: "LOCKED", minutesLeft: minutesUntil(user.otpLockedUntil) };
  }
  if (!user.otpCode || !user.otpExpiresAt || user.otpExpiresAt < now) {
    return { ok: false, reason: "EXPIRED" };
  }

  // Reserve this attempt before comparing. Postgres re-checks the condition
  // under the row lock, so of many simultaneous guesses only as many as are
  // left get a slot; the rest are refused without ever being compared.
  const max = MAX_ATTEMPTS();
  const reserved = await prisma.user.updateMany({
    where: {
      id: user.id,
      otpCode: { not: null },
      otpAttempts: { lt: max },
      OR: [{ otpLockedUntil: null }, { otpLockedUntil: { lte: now } }],
    },
    data: { otpAttempts: { increment: 1 } },
  });
  if (reserved.count === 0) {
    const fresh = await prisma.user.findUnique({
      where: { id: user.id },
      select: { otpLockedUntil: true },
    });
    return {
      ok: false,
      reason: "LOCKED",
      minutesLeft: fresh?.otpLockedUntil ? minutesUntil(fresh.otpLockedUntil) : LOCKOUT_MINUTES(),
    };
  }

  if (sameCode(user.otpCode, code)) {
    await prisma.user.update({ where: { id: user.id }, data: { otpAttempts: 0 } });
    return { ok: true, user };
  }

  // Wrong. The hourly cap counts across every code this account is sent.
  const hourly = await rateLimit(`otp-fail:${user.id}`, OTP_HOURLY_FAILURES, HOUR_MS, {
    failClosed: true,
  });
  const after = await prisma.user.findUnique({
    where: { id: user.id },
    select: { otpAttempts: true },
  });
  const attempts = after?.otpAttempts ?? max;

  if (!hourly.allowed || attempts >= max) {
    const lockMs = hourly.allowed ? LOCKOUT_MINUTES() * 60 * 1000 : HOUR_MS;
    const until = new Date(Date.now() + lockMs);
    // The code goes with the lockout: nothing is left to guess at.
    await prisma.user.update({
      where: { id: user.id },
      data: { otpLockedUntil: until, otpCode: null, otpExpiresAt: null },
    });
    return { ok: false, reason: "LOCKED", minutesLeft: minutesUntil(until) };
  }

  return { ok: false, reason: "INVALID", attemptsLeft: max - attempts };
}

/** Single use: called once a correct code has signed somebody in. */
export async function consumeOtp(userId: string) {
  await prisma.user.update({
    where: { id: userId },
    data: { otpCode: null, otpExpiresAt: null, otpAttempts: 0, otpLockedUntil: null },
  });
}

export type IssueResult =
  | { ok: true; code: string }
  | { ok: false; reason: "LOCKED"; minutesLeft: number }
  | { ok: false; reason: "TOO_MANY" | "SMS_FAILED" };

/**
 * Store a fresh code for this account and text it.
 *
 * The wrong-guess counter is carried over to the new code; only a lockout
 * that has run out starts it again. If the text fails, the code is removed,
 * so there is never a stored code that nobody received.
 */
export async function issueOtp(
  user: Pick<User, "id" | "phone" | "otpLockedUntil">,
  opts: { ip?: string | null; locale?: string; to?: string } = {},
): Promise<IssueResult> {
  // Usually the account's own number; a number being switched to otherwise.
  const destination = opts.to ?? user.phone;
  if (!destination) return { ok: false, reason: "SMS_FAILED" };

  const now = new Date();
  if (user.otpLockedUntil && user.otpLockedUntil > now) {
    return { ok: false, reason: "LOCKED", minutesLeft: minutesUntil(user.otpLockedUntil) };
  }

  if (opts.ip) {
    const fromHere = await rateLimit(`otp-send:${opts.ip}`, SENDS_PER_ADDRESS, HOUR_MS, {
      failClosed: true,
    });
    if (!fromHere.allowed) return { ok: false, reason: "TOO_MANY" };
  }
  const siteWide = await rateLimit("otp-send:all", DAILY_SEND_CAP(), 24 * HOUR_MS, {
    failClosed: true,
  });
  if (!siteWide.allowed) {
    console.error("[otp] Daily code limit reached; refusing to send more today.");
    return { ok: false, reason: "TOO_MANY" };
  }

  const code = generateOtp();
  const lockExpired = user.otpLockedUntil != null && user.otpLockedUntil <= now;
  await prisma.user.update({
    where: { id: user.id },
    data: {
      otpCode: code,
      otpExpiresAt: new Date(Date.now() + EXPIRY_MINUTES() * 60 * 1000),
      ...(lockExpired ? { otpAttempts: 0, otpLockedUntil: null } : {}),
    },
  });

  const sent = await sendOtpSms(destination, code, user.id, opts.locale);
  if (!sent.success) {
    console.error(`[otp] SMS delivery failed for ${destination}:`, sent.error);
    await prisma.user.update({
      where: { id: user.id },
      data: { otpCode: null, otpExpiresAt: null },
    });
    return { ok: false, reason: "SMS_FAILED" };
  }

  return { ok: true, code };
}
