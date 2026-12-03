/**
 * app/api/me/route.ts
 *
 * DELETE /api/me — close your own account.
 *
 * The privacy policy promises this, so it cannot depend on emailing someone.
 * What it does is the same as the User Manager's delete: personal details are
 * erased and the row is kept for the ledger (lib/account-erasure.ts).
 *
 * It asks for the password, because an unattended signed-in phone should not
 * be enough to destroy an account — unless the session began with a one-time
 * code moments ago, which proves the same thing for someone who never had or
 * no longer remembers a password.
 *
 * Admin accounts cannot close themselves here: losing the last super admin by
 * a click is not recoverable from the app.
 */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { canResetWithoutCurrent } from "@/lib/password-policy";
import { eraseAccount, openObligations } from "@/lib/account-erasure";
import { z } from "zod";

const Schema = z.object({
  password: z.string().max(200).optional(),
});

export async function DELETE(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    }

    const parsed = Schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, role: true, passwordHash: true, isSuspended: true },
    });
    if (!user || user.isSuspended) {
      return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    }

    if (user.role === "SUPER_ADMIN" || user.role === "SUB_ADMIN") {
      return NextResponse.json(
        { error: "Admin accounts are closed by a super admin from the Team page." },
        { status: 403 },
      );
    }

    if (user.passwordHash && !canResetWithoutCurrent(session.user.codeSignInAt)) {
      const ok = parsed.data.password
        ? await verifyPassword(parsed.data.password, user.passwordHash)
        : false;
      if (!ok) {
        return NextResponse.json(
          { error: "That is not your current password." },
          { status: 403 },
        );
      }
    }

    const { openBookings, pendingPayouts } = await openObligations(user.id);
    if (openBookings > 0) {
      return NextResponse.json(
        {
          error:
            "You have a booking that isn't finished yet. Close your account once it's completed or cancelled.",
        },
        { status: 409 },
      );
    }
    if (pendingPayouts > 0) {
      return NextResponse.json(
        { error: "You have a payout still on its way. Close your account once it has been paid." },
        { status: 409 },
      );
    }

    await eraseAccount(user.id, user.id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[DELETE /api/me]", error);
    return NextResponse.json(
      { error: "We couldn’t close your account. Please try again." },
      { status: 500 },
    );
  }
}
