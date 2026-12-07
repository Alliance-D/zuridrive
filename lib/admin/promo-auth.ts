// Who may change promotions and promo codes, for the admin routes.

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireModuleAccess, requireRole } from "@/lib/api-guard";

/** Promotions: Communications, or Super Admin. */
export async function authorisePromotions(): Promise<{ userId: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  if (!(await requireModuleAccess(session.user.id, "COMMUNICATIONS"))) {
    return NextResponse.json({ error: "You don't have access to promotions." }, { status: 403 });
  }
  return { userId: session.user.id };
}

/** Promo codes and their monthly limit take money off fees: Super Admin only. */
export async function authorisePromoCodes(): Promise<{ userId: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  if (!(await requireRole(session.user.id, ["SUPER_ADMIN"]))) {
    return NextResponse.json({ error: "Only a Super Admin can change promo codes." }, { status: 403 });
  }
  return { userId: session.user.id };
}

/** The first validation message, for the form. */
export function firstIssue(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? "Check the form and try again.";
}
