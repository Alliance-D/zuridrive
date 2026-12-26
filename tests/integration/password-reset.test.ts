/**
 * Getting back in, and keeping the number honest.
 *
 *   - A forgotten password is reset with a code texted to the number; codes no
 *     longer sign anyone in on their own.
 *   - Changing the password from the profile always asks for the current one.
 *   - A new phone number is checked as free, then confirmed with a code sent
 *     to it before it replaces the old one.
 *   - In an emergency a Super Admin can issue a temporary password, which
 *     signs the account out everywhere and must be changed at the next sign-in.
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeClient, makeAdmin } from "../helpers/factories";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { passwordSchema, temporaryPassword } from "@/lib/password-policy";

let currentUser: { id: string; role?: string } | null = null;

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(async () => (currentUser ? { user: currentUser } : null)),
}));

vi.mock("@/lib/sms", () => ({
  sendSms: vi.fn(async () => ({ success: true })),
  sendOtpSms: vi.fn(async () => ({ success: true })),
  generateOtp: vi.fn(() => "123456"),
  SMS_TEMPLATES: new Proxy({}, { get: () => () => "sms" }),
}));

const { PUT: changePassword } = await import("@/app/api/me/password/route");
const { POST: requestCode } = await import("@/app/api/auth/otp/route");
const { POST: resetPassword } = await import("@/app/api/auth/reset-password/route");
const { POST: phoneAction } = await import("@/app/api/me/phone/route");
const { POST: adminUserAction } = await import("@/app/api/admin/users/[id]/route");

function req(url: string, body: unknown, method = "POST") {
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.20" },
    body: JSON.stringify(body),
  });
}

beforeEach(async () => {
  await resetDatabase();
  currentUser = null;
  process.env.AT_API_KEY = "key";
  process.env.AT_USERNAME = "user";
});
afterAll(async () => {
  delete process.env.AT_API_KEY;
  delete process.env.AT_USERNAME;
  await disconnect();
});

describe("forgot password", () => {
  it("resets the password with the texted code and signs other sessions out", async () => {
    const user = await makeClient({
      phone: "+250788100200",
      passwordHash: await hashPassword("forgotten-one-1"),
    });

    expect((await requestCode(req("/api/auth/otp", { phone: "0788100200" }))).status).toBe(200);

    const res = await resetPassword(
      req("/api/auth/reset-password", {
        phone: "0788100200",
        code: "123456",
        password: "remembered-now-2",
      }),
    );
    expect(res.status).toBe(200);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await verifyPassword("remembered-now-2", after.passwordHash!)).toBe(true);
    expect(after.sessionsValidFrom).not.toBeNull();
    expect(after.otpCode).toBeNull();
    expect(after.phoneVerifiedAt).not.toBeNull();
  });

  it("refuses a wrong code and keeps the old password", async () => {
    const user = await makeClient({
      phone: "+250788100201",
      passwordHash: await hashPassword("forgotten-one-1"),
    });
    await requestCode(req("/api/auth/otp", { phone: "0788100201" }));

    const res = await resetPassword(
      req("/api/auth/reset-password", {
        phone: "0788100201",
        code: "654321",
        password: "remembered-now-2",
      }),
    );
    expect(res.status).toBe(401);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await verifyPassword("forgotten-one-1", after.passwordHash!)).toBe(true);
  });

  it("answers the same for a number with no account, without sending anything", async () => {
    const res = await requestCode(req("/api/auth/otp", { phone: "0788100299" }));
    expect(res.status).toBe(200);
    expect(await prisma.user.count()).toBe(0);
  });
});

describe("PUT /api/me/password", () => {
  it("always asks for the current password", async () => {
    const user = await makeClient({ passwordHash: await hashPassword("forgotten-one-1") });
    currentUser = { id: user.id };

    expect((await changePassword(req("/api/me/password", { newPassword: "remembered-now-2" }, "PUT"))).status).toBe(400);
    expect(
      (await changePassword(
        req("/api/me/password", { currentPassword: "wrong-guess-3", newPassword: "remembered-now-2" }, "PUT"),
      )).status,
    ).toBe(403);
    expect(
      (await changePassword(
        req("/api/me/password", { currentPassword: "forgotten-one-1", newPassword: "remembered-now-2" }, "PUT"),
      )).status,
    ).toBe(200);
  });
});

describe("changing the phone number", () => {
  it("refuses a number another account already has", async () => {
    await makeClient({ phone: "+250788300300" });
    const me = await makeClient({ phone: "+250788300301" });
    currentUser = { id: me.id };

    const res = await phoneAction(req("/api/me/phone", { action: "send", phone: "0788300300" }));
    expect(res.status).toBe(409);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: me.id } })).phone).toBe("+250788300301");
  });

  it("switches only once the code sent to the new number comes back", async () => {
    const me = await makeClient({ phone: "+250788300302" });
    currentUser = { id: me.id };

    const sent = await phoneAction(req("/api/me/phone", { action: "send", phone: "0788300303" }));
    expect(sent.status).toBe(200);
    let row = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });
    expect(row.phone).toBe("+250788300302");
    expect(row.pendingPhone).toBe("+250788300303");

    expect((await phoneAction(req("/api/me/phone", { action: "verify", code: "000000" }))).status).toBe(401);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: me.id } })).phone).toBe("+250788300302");

    const ok = await phoneAction(req("/api/me/phone", { action: "verify", code: "123456" }));
    expect(ok.status).toBe(200);
    row = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });
    expect(row.phone).toBe("+250788300303");
    expect(row.pendingPhone).toBeNull();
    expect(row.phoneVerifiedAt).not.toBeNull();
  });

  it("confirms the account's own number with a code", async () => {
    const me = await makeClient({ phone: "+250788300304", phoneVerifiedAt: null });
    currentUser = { id: me.id };

    expect((await phoneAction(req("/api/me/phone", { action: "send" }))).status).toBe(200);
    expect((await phoneAction(req("/api/me/phone", { action: "verify", code: "123456" }))).status).toBe(200);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });
    expect(row.phone).toBe("+250788300304");
    expect(row.phoneVerifiedAt).not.toBeNull();
  });

  it("changes straight away when no code can be sent, still refusing a taken number", async () => {
    delete process.env.AT_API_KEY;
    delete process.env.AT_USERNAME;
    await makeClient({ phone: "+250788300305" });
    const me = await makeClient({ phone: "+250788300306" });
    currentUser = { id: me.id };

    expect((await phoneAction(req("/api/me/phone", { action: "send", phone: "0788300305" }))).status).toBe(409);
    expect((await phoneAction(req("/api/me/phone", { action: "send", phone: "0788300307" }))).status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: me.id } })).phone).toBe("+250788300307");
  });
});

describe("temporary password", () => {
  const issue = (userId: string) =>
    adminUserAction(
      req(`/api/admin/users/${userId}`, {
        action: "reset_password",
        reason: "Lost access to their phone number",
      }),
      { params: { id: userId } },
    );

  it("makes passwords the policy accepts", () => {
    for (let i = 0; i < 20; i++) {
      const p = temporaryPassword();
      expect(p).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
      expect(passwordSchema.safeParse(p).success).toBe(true);
    }
  });

  it("is issued by a Super Admin once, signs the account out and must be changed", async () => {
    const admin = await makeAdmin("SUPER_ADMIN");
    // Signed up normally, so the terms were accepted then and aren't asked again.
    const user = await makeClient({
      passwordHash: await hashPassword("forgotten-one-1"),
      termsAcceptedAt: new Date(),
      termsVersion: "2026-12-07",
    });
    currentUser = { id: admin.id, role: "SUPER_ADMIN" };

    const res = await issue(user.id);
    expect(res.status).toBe(200);
    const { temporaryPassword: given } = await res.json();

    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await verifyPassword(given, row.passwordHash!)).toBe(true);
    expect(row.mustChangePassword).toBe(true);
    expect(row.sessionsValidFrom).not.toBeNull();

    const log = await prisma.adminAction.findFirst({ where: { actionType: "USER_PASSWORD_RESET" } });
    expect(log?.targetId).toBe(user.id);
    expect(JSON.stringify(log)).not.toContain(given);

    // Choosing their own clears the flag.
    currentUser = { id: user.id };
    expect(
      (await changePassword(
        req("/api/me/password", { currentPassword: given, newPassword: "my-own-again-4" }, "PUT"),
      )).status,
    ).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).mustChangePassword).toBe(false);
  });

  it("is refused to a sub-admin", async () => {
    const sub = await makeAdmin("SUB_ADMIN");
    const user = await makeClient({ passwordHash: await hashPassword("forgotten-one-1") });
    currentUser = { id: sub.id, role: "SUB_ADMIN" };
    await prisma.subAdminProfile.upsert({
      where: { userId: sub.id },
      update: { roleModules: ["USER_MANAGER"] },
      create: { userId: sub.id, roleModules: ["USER_MANAGER"], createdById: sub.id },
    });

    expect((await issue(user.id)).status).toBe(403);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await verifyPassword("forgotten-one-1", row.passwordHash!)).toBe(true);
    expect(row.mustChangePassword).toBe(false);
  });
});
