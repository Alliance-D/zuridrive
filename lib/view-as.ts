// =============================================================================
// ZuriDrive — View as user
//
// A Super Admin, or a sub-admin given the View as user permission, can see the
// site exactly as one client or owner sees it, to help them.
//
//   • A reason is required, and every start, switch to acting, and end is in
//     the audit log. ViewAsSession keeps the same record.
//   • View only at first: middleware refuses every change (lib/view-as-rules).
//   • Acting on the account needs a second confirmation, with its own reason.
//     Even then the password, phone, payout details, payments and closing the
//     account stay off.
//   • It ends after 30 minutes, or when the admin ends it or signs out.
//   • Only clients and owners can be viewed, never another admin.
//
// How it works: the admin's own sign-in token carries the session id
// (token.viewAs). On every request the jwt callback in lib/auth-options.ts
// checks the row with resolveViewAs(); while it is live, the session callback
// hands pages the person's identity instead of the admin's, so every page
// shows what they would see. The admin's own identity stays on the token, and
// comes back the moment the row ends.
// =============================================================================

import type { ViewAsSession, User } from "@prisma/client";
import { prisma } from "@/lib/db";
import { logAdminAction } from "@/lib/admin-logger";
import { VIEW_AS_MINUTES, type ViewAsMode } from "@/lib/view-as-rules";

export { VIEW_AS_MINUTES };

/**
 * May this admin view as users? Super Admins always; sub-admins with the
 * permission. Read here rather than through lib/api-guard, which imports the
 * auth options that import this file.
 */
export async function canViewAs(adminId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: adminId },
    select: { role: true, isSuspended: true, subAdminProfile: { select: { roleModules: true } } },
  });
  if (!user || user.isSuspended) return false;
  if (user.role === "SUPER_ADMIN") return true;
  return user.role === "SUB_ADMIN" && (user.subAdminProfile?.roleModules.includes("VIEW_AS_USER") ?? false);
}

export class ViewAsError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Starts viewing as someone. Ends any view this admin already had open. */
export async function startViewAs(
  opts: { adminId: string; targetId: string; reason: string },
  now: Date = new Date(),
): Promise<ViewAsSession> {
  if (opts.adminId === opts.targetId) throw new ViewAsError(400, "You can't view as yourself.");
  const target = await prisma.user.findUnique({ where: { id: opts.targetId }, select: { role: true, name: true } });
  if (!target) throw new ViewAsError(404, "User not found.");
  if (target.role !== "CLIENT" && target.role !== "OWNER") {
    throw new ViewAsError(403, "Only clients and owners can be viewed.");
  }

  const open = await prisma.viewAsSession.findMany({ where: { adminId: opts.adminId, endedAt: null } });
  for (const s of open) await endViewAs(s.id, opts.adminId, "replaced", now);

  const session = await prisma.viewAsSession.create({
    data: {
      adminId: opts.adminId,
      targetId: opts.targetId,
      reason: opts.reason,
      expiresAt: new Date(now.getTime() + VIEW_AS_MINUTES * 60_000),
      startedAt: now,
    },
  });
  await logAdminAction({
    actorId: opts.adminId,
    action: "USER_VIEW_AS_STARTED",
    targetType: "User",
    targetId: opts.targetId,
    targetUserId: opts.targetId,
    description: `Started viewing as ${target.name ?? "a user"} (view only)`,
    reason: opts.reason,
    metadata: { viewAsSessionId: session.id, expiresAt: session.expiresAt.toISOString() },
  });
  return session;
}

/** The second confirmation: changes are allowed from now on, within the rules. */
export async function startActing(
  opts: { sessionId: string; adminId: string; reason: string },
  now: Date = new Date(),
): Promise<ViewAsSession> {
  const session = await liveSession(opts.sessionId, opts.adminId, now);
  if (!session) throw new ViewAsError(409, "This view has ended.");
  if (session.mode === "ACT") return session;
  const updated = await prisma.viewAsSession.update({
    where: { id: session.id },
    data: { mode: "ACT", actingReason: opts.reason, actingAt: now },
  });
  await logAdminAction({
    actorId: opts.adminId,
    action: "USER_VIEW_AS_ACTING",
    targetType: "User",
    targetId: session.targetId,
    targetUserId: session.targetId,
    description: "Confirmed acting on the account while viewing it",
    reason: opts.reason,
    metadata: { viewAsSessionId: session.id },
  });
  return updated;
}

/** Ends a view. Safe to call twice. */
export async function endViewAs(
  sessionId: string,
  adminId: string,
  why: "ended" | "expired" | "replaced" | "signed out",
  now: Date = new Date(),
): Promise<void> {
  const row = await prisma.viewAsSession.findUnique({ where: { id: sessionId } });
  if (!row || row.adminId !== adminId || row.endedAt) return;
  // An expired view ended when its time ran out, not when it was noticed.
  const endedAt = why === "expired" ? row.expiresAt : now;
  const ended = await prisma.viewAsSession.updateMany({
    where: { id: sessionId, adminId, endedAt: null },
    data: { endedAt, endReason: why },
  });
  if (ended.count === 0) return;
  await logAdminAction({
    actorId: adminId,
    action: "USER_VIEW_AS_ENDED",
    targetType: "User",
    targetId: row.targetId,
    targetUserId: row.targetId,
    description: why === "expired" ? "View as user ended after 30 minutes" : why === "ended" ? "Ended view as user" : `View as user ended (${why})`,
    metadata: { viewAsSessionId: row.id, mode: row.mode, startedAt: row.startedAt.toISOString() },
  });
}

async function liveSession(sessionId: string, adminId: string, now: Date): Promise<ViewAsSession | null> {
  const s = await prisma.viewAsSession.findUnique({ where: { id: sessionId } });
  if (!s || s.adminId !== adminId || s.endedAt || s.expiresAt <= now) return null;
  return s;
}

/** The person being viewed, as the session callback needs them. */
export type ViewedUser = Pick<User, "id" | "phone" | "name" | "email" | "role" | "isVerified"> & {
  isOnboardingComplete?: boolean;
};

export interface LiveViewAs {
  sessionId: string;
  mode: ViewAsMode;
  expiresAt: number;
  user: ViewedUser;
}

/**
 * The live view for this admin's token, or null once it has ended, expired or
 * isn't theirs. An expired view is closed and logged here, the first time it
 * is noticed.
 */
export async function resolveViewAs(sessionId: string, adminId: string, now: Date = new Date()): Promise<LiveViewAs | null> {
  const s = await prisma.viewAsSession.findUnique({
    where: { id: sessionId },
    include: {
      target: {
        select: {
          id: true,
          phone: true,
          name: true,
          email: true,
          role: true,
          isVerified: true,
          carOwnerProfile: { select: { isOnboardingComplete: true } },
        },
      },
    },
  });
  if (!s || s.adminId !== adminId || s.endedAt) return null;
  if (s.expiresAt <= now) {
    await endViewAs(s.id, adminId, "expired", now).catch((e) => console.error("[view-as] expire failed", e));
    return null;
  }
  const { carOwnerProfile, ...user } = s.target;
  return {
    sessionId: s.id,
    mode: s.mode,
    expiresAt: s.expiresAt.getTime(),
    user: { ...user, isOnboardingComplete: carOwnerProfile?.isOnboardingComplete ?? undefined },
  };
}

/** Whether this admin may start viewing this session id from the client. */
export async function claimViewAs(sessionId: string, adminId: string, now: Date = new Date()): Promise<boolean> {
  return (await liveSession(sessionId, adminId, now)) !== null;
}
