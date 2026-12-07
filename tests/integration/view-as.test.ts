/**
 * View as user: who may start it, what the session looks like while it runs,
 * that changes are refused until a second confirmation (and some always), and
 * that it ends on time and is logged.
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import type { JWT } from "next-auth/jwt";
import type { Session } from "next-auth";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeClient, makeOwner, makeAdmin, makeSettings } from "../helpers/factories";

let currentSession: Partial<Session> | null = null;

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(async () => currentSession),
}));

// The locale half of middleware isn't under test, and next-intl's ESM build
// doesn't load under vitest.
vi.mock("next-intl/middleware", () => ({ default: () => () => new Response(null) }));

process.env.NEXTAUTH_SECRET = "view-as-test-secret";

const { authOptions } = await import("@/lib/auth-options");
const { startViewAs, resolveViewAs, ViewAsError } = await import("@/lib/view-as");
const { POST: startRoute } = await import("@/app/api/admin/view-as/route");
const { POST: actRoute } = await import("@/app/api/admin/view-as/act/route");
const { POST: endRoute } = await import("@/app/api/admin/view-as/end/route");
const { PATCH: ownerProfile } = await import("@/app/api/owner/profile/route");
const { default: middleware } = await import("@/middleware");
const { encode } = await import("next-auth/jwt");
const { NextRequest } = await import("next/server");

function req(url: string, body: unknown = {}, method = "POST") {
  return new Request(`http://test${url}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
}

/** The token after sign-in and, optionally, a client-side update({ viewAs }). */
async function tokenFor(adminId: string, viewAs?: string | null): Promise<JWT> {
  const jwt = authOptions.callbacks!.jwt!;
  const base = { id: adminId, iat: Math.floor(Date.now() / 1000) } as unknown as JWT;
  if (viewAs === undefined) return base;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (await jwt({ token: base, trigger: "update", session: { viewAs } } as any)) as JWT;
}

async function sessionFor(token: JWT): Promise<Session> {
  const fn = authOptions.callbacks!.session!;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (await fn({ session: { user: {} as Session["user"], expires: "" }, token } as any)) as Session;
}

beforeEach(async () => {
  await resetDatabase();
  await makeSettings();
  currentSession = null;
});

afterAll(disconnect);

describe("starting", () => {
  it("needs a reason, and only a Super Admin or a sub-admin with the permission", async () => {
    const client = await makeClient();
    const sub = await makeAdmin("SUB_ADMIN");
    await prisma.subAdminProfile.create({ data: { userId: sub.id, roleModules: ["USER_MANAGER"], createdById: sub.id } });

    currentSession = { user: { id: sub.id } as Session["user"] };
    expect((await startRoute(req("/api/admin/view-as", { userId: client.id, reason: "Checking their booking" }))).status).toBe(403);

    await prisma.subAdminProfile.update({ where: { userId: sub.id }, data: { roleModules: ["USER_MANAGER", "VIEW_AS_USER"] } });
    expect((await startRoute(req("/api/admin/view-as", { userId: client.id, reason: "short" }))).status).toBe(400);
    const res = await startRoute(req("/api/admin/view-as", { userId: client.id, reason: "Can't find their Saturday booking" }));
    expect(res.status).toBe(200);
    expect((await res.json()).home).toBe("/dashboard");

    const log = await prisma.adminAction.findFirstOrThrow({ where: { actionType: "USER_VIEW_AS_STARTED" } });
    expect(log).toMatchObject({ actorId: sub.id, targetUserId: client.id, reason: "Can't find their Saturday booking" });
  });

  it("never lets an admin be viewed", async () => {
    const admin = await makeAdmin();
    const other = await makeAdmin("SUB_ADMIN");
    await expect(startViewAs({ adminId: admin.id, targetId: other.id, reason: "Curious about this" })).rejects.toBeInstanceOf(ViewAsError);
  });
});

describe("while viewing", () => {
  it("shows pages the person, and keeps who is really there", async () => {
    const admin = await makeAdmin();
    const { user: owner } = await makeOwner();
    const view = await startViewAs({ adminId: admin.id, targetId: owner.id, reason: "Owner can't see a request" });

    const session = await sessionFor(await tokenFor(admin.id, view.id));
    expect(session.user).toMatchObject({ id: owner.id, role: "OWNER", roleModules: [] });
    expect(session.viewAs).toMatchObject({ sessionId: view.id, mode: "VIEW", adminId: admin.id });
  });

  it("ignores a view id that belongs to another admin", async () => {
    const mine = await makeAdmin();
    const theirs = await makeAdmin();
    const view = await startViewAs({ adminId: theirs.id, targetId: (await makeClient()).id, reason: "Helping with a refund" });
    const session = await sessionFor(await tokenFor(mine.id, view.id));
    expect(session.user.id).toBe(mine.id);
    expect(session.viewAs).toBeUndefined();
  });

  it("ends after 30 minutes, closed and logged", async () => {
    const admin = await makeAdmin();
    const view = await startViewAs({ adminId: admin.id, targetId: (await makeClient()).id, reason: "Checking their credit" });
    const later = new Date(Date.now() + 31 * 60_000);
    expect(await resolveViewAs(view.id, admin.id, later)).toBeNull();
    const row = await prisma.viewAsSession.findUniqueOrThrow({ where: { id: view.id } });
    expect(row).toMatchObject({ endReason: "expired", endedAt: view.expiresAt });
    expect(await prisma.adminAction.count({ where: { actionType: "USER_VIEW_AS_ENDED" } })).toBe(1);
  });
});

describe("changes", () => {
  async function apiCall(token: JWT, method: string, path: string) {
    const cookie = await encode({ token, secret: process.env.NEXTAUTH_SECRET! });
    return middleware(
      new NextRequest(`http://localhost${path}`, { method, headers: { cookie: `next-auth.session-token=${cookie}` } }),
    );
  }

  it("are refused while view only, allowed once confirmed, and some never", async () => {
    const admin = await makeAdmin();
    const client = await makeClient();
    const view = await startViewAs({ adminId: admin.id, targetId: client.id, reason: "Booking stuck on payment" });
    let token = await tokenFor(admin.id, view.id);

    expect((await apiCall(token, "GET", "/api/bookings")).status).toBe(200);
    const refused = await apiCall(token, "POST", "/api/bookings");
    expect(refused.status).toBe(403);
    expect((await refused.json()).viewAs).toBe("viewOnly");
    expect((await apiCall(token, "POST", "/api/admin/view-as/end")).status).toBe(200);

    currentSession = await sessionFor(token);
    expect((await actRoute(req("/api/admin/view-as/act", { reason: "short" }))).status).toBe(400);
    expect((await actRoute(req("/api/admin/view-as/act", { reason: "Cancel the duplicate request" }))).status).toBe(200);
    token = await tokenFor(admin.id, view.id);
    expect(token.viewAs?.mode).toBe("ACT");

    expect((await apiCall(token, "POST", "/api/bookings")).status).toBe(200);
    for (const [method, path] of [
      ["PUT", "/api/me/password"],
      ["DELETE", "/api/me"],
      ["POST", "/api/bookings/abc/payment"],
      ["POST", "/api/owner/subscription"],
      ["POST", "/api/auth/otp"],
    ]) {
      expect((await apiCall(token, method, path)).status, `${method} ${path}`).toBe(403);
    }
    expect(await prisma.adminAction.count({ where: { actionType: "USER_VIEW_AS_ACTING" } })).toBe(1);
  });

  it("never touch an owner's payout details, even when acting", async () => {
    const admin = await makeAdmin();
    const { user: owner, profile } = await makeOwner();
    const view = await startViewAs({ adminId: admin.id, targetId: owner.id, reason: "Fix their business name" });
    await prisma.viewAsSession.update({ where: { id: view.id }, data: { mode: "ACT" } });
    currentSession = await sessionFor(await tokenFor(admin.id, view.id));

    const body = { name: "Owner Name", momoNumber: profile.momoNumber };
    expect((await ownerProfile(req("/api/owner/profile", body, "PATCH"))).status).toBe(200);
    const changed = await ownerProfile(req("/api/owner/profile", { ...body, momoNumber: "0788000999" }, "PATCH"));
    expect(changed.status).toBe(403);
    expect((await prisma.carOwnerProfile.findUniqueOrThrow({ where: { id: profile.id } })).momoNumber).toBe(profile.momoNumber);
  });
});

describe("ending", () => {
  it("closes the view, logs it, and the admin is themselves again", async () => {
    const admin = await makeAdmin();
    const client = await makeClient();
    const view = await startViewAs({ adminId: admin.id, targetId: client.id, reason: "Showing them the credit page" });
    currentSession = await sessionFor(await tokenFor(admin.id, view.id));

    const res = await endRoute();
    expect((await res.json()).back).toBe(`/admin/users/${client.id}`);
    expect((await prisma.viewAsSession.findUniqueOrThrow({ where: { id: view.id } })).endReason).toBe("ended");

    const after = await sessionFor(await tokenFor(admin.id, view.id));
    expect(after.user.id).toBe(admin.id);
    expect(after.viewAs).toBeUndefined();
  });

  it("a new view replaces the one already open", async () => {
    const admin = await makeAdmin();
    const first = await startViewAs({ adminId: admin.id, targetId: (await makeClient()).id, reason: "First person to help" });
    await startViewAs({ adminId: admin.id, targetId: (await makeClient()).id, reason: "Second person to help" });
    expect((await prisma.viewAsSession.findUniqueOrThrow({ where: { id: first.id } })).endReason).toBe("replaced");
  });
});
