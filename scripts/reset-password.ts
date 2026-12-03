/**
 * scripts/reset-password.ts — set a new password for an account directly in
 * the database, for when nobody can get in through the site.
 *
 * The site's own recovery is a one-time code by SMS. That does nothing for an
 * admin when SMS is not configured, or for the last super admin, who has no
 * one above them to ask. This is the deliberate, out-of-band way back in: it
 * needs the database URL, which is the real credential here.
 *
 *   DATABASE_URL="postgresql://..." npx tsx scripts/reset-password.ts +250780000001
 *
 * Use the direct (non-pooled) connection string. The password is read from
 * the terminal with echo off, so it never lands in shell history. Every
 * existing session for the account is ended, the same as a change made in the
 * app (see app/api/me/password/route.ts).
 */

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { createInterface } from "node:readline";
import { normalizePhone } from "../lib/phone";
import { passwordSchema } from "../lib/password-policy";

const BCRYPT_SALT_ROUNDS = 12; // Same as lib/auth.ts hashPassword.

const rl = createInterface({ input: process.stdin, output: process.stdout });
let muted = false;
// Swallow what readline would echo while a password is being typed.
const echo = rl as unknown as { _writeToOutput: (s: string) => void };
const writeToOutput = echo._writeToOutput.bind(rl);
echo._writeToOutput = (s: string) => {
  if (!muted) writeToOutput(s);
};

// Lines are queued as they arrive rather than asked for on demand, so input
// piped in (or typed ahead) is not lost while the database lookup runs.
const lines: string[] = [];
const waiting: ((line: string | null) => void)[] = [];
let ended = false;
rl.on("line", (line) => {
  const next = waiting.shift();
  if (next) next(line);
  else lines.push(line);
});
rl.on("close", () => {
  ended = true;
  for (const next of waiting.splice(0)) next(null);
});

async function ask(question: string, hidden = false): Promise<string> {
  process.stdout.write(question);
  muted = hidden;
  const answer =
    lines.length > 0
      ? lines.shift()!
      : ended
        ? null
        : await new Promise<string | null>((resolve) => waiting.push(resolve));
  muted = false;
  if (hidden) process.stdout.write("\n");
  if (answer === null) {
    console.error("\nInput ended. Nothing was changed.");
    process.exit(1);
  }
  return answer;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Pass the database you mean to change explicitly.");
    process.exit(1);
  }

  const raw = process.argv[2];
  const phone = raw ? normalizePhone(raw.trim(), "RW") : null;
  if (!phone) {
    console.error("Usage: npx tsx scripts/reset-password.ts <phone number>");
    process.exit(1);
  }

  let host = "(unparsed)";
  try {
    host = new URL(url).host;
  } catch {}

  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const user = await prisma.user.findUnique({
      where: { phone },
      select: { id: true, name: true, role: true, isSuspended: true },
    });
    if (!user) {
      console.error(`No account with phone ${phone} on ${host}.`);
      process.exit(1);
    }

    console.log(`Database: ${host}`);
    console.log(`Account:  ${user.name ?? "(no name)"} — ${user.role} — ${phone}`);
    if (user.isSuspended) {
      console.log("Note: this account is suspended. A new password will not let it sign in.");
    }

    const password = await ask("New password: ", true);
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) {
      console.error(parsed.error.issues[0]?.message ?? "That password is not acceptable.");
      process.exit(1);
    }
    if ((await ask("Again: ", true)) !== password) {
      console.error("The two passwords don't match. Nothing was changed.");
      process.exit(1);
    }

    if ((await ask(`Set this password on ${host}? Type yes: `)).trim().toLowerCase() !== "yes") {
      console.log("Nothing was changed.");
      return;
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          sessionsValidFrom: new Date(),
          otpCode: null,
          otpExpiresAt: null,
          otpAttempts: 0,
          otpLockedUntil: null,
        },
      }),
      // Clear any lockout from the guesses that led here.
      prisma.rateLimit.deleteMany({ where: { key: `login:${phone}` } }),
    ]);

    console.log("Done. Sign in at /login with this phone number and the new password.");
  } finally {
    rl.close();
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
