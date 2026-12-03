/**
 * Forgetting a password is recoverable.
 *
 * The login page sends anyone who forgot their password to sign in with a
 * one-time code. That used to be a dead end: once in, changing the password
 * asked for the current one — the very thing they had forgotten. A session
 * that began with a code now gets a short window to set a new one without it,
 * and only that window.
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeClient } from "../helpers/factories";
import { hashPassword, verifyPassword } from "@/lib/auth";
import {
  CODE_SIGN_IN_RESET_WINDOW_MS,
  canResetWithoutCurrent,
} from "@/lib/password-policy";

let currentUser: { id: string; codeSignInAt?: number } | null = null;

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(async () =>
    currentUser ? { user: currentUser } : null,
  ),
}));

const { PUT } = await import("@/app/api/me/password/route");

function put(body: unknown) {
  return PUT(
    new NextRequest("http://localhost/api/me/password", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(async () => {
  await resetDatabase();
  currentUser = null;
});
afterAll(disconnect);

describe("the reset window", () => {
  it("opens on a code sign-in and closes after fifteen minutes", () => {
    const now = Date.now();
    expect(canResetWithoutCurrent(now, now)).toBe(true);
    expect(canResetWithoutCurrent(now - CODE_SIGN_IN_RESET_WINDOW_MS + 1000, now)).toBe(true);
    expect(canResetWithoutCurrent(now - CODE_SIGN_IN_RESET_WINDOW_MS, now)).toBe(false);
  });

  it("never opens for a password sign-in", () => {
    expect(canResetWithoutCurrent(undefined)).toBe(false);
    expect(canResetWithoutCurrent(null)).toBe(false);
  });

  it("does not trust a sign-in time in the future", () => {
    const now = Date.now();
    expect(canResetWithoutCurrent(now + 60_000, now)).toBe(false);
  });
});

describe("PUT /api/me/password", () => {
  it("lets someone who just signed in by code replace a forgotten password", async () => {
    const user = await makeClient({ passwordHash: await hashPassword("forgotten-one-1") });
    currentUser = { id: user.id, codeSignInAt: Date.now() };

    const res = await put({ newPassword: "remembered-now-2" });
    expect(res.status).toBe(200);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await verifyPassword("remembered-now-2", after.passwordHash!)).toBe(true);
    expect(after.sessionsValidFrom).not.toBeNull();
  });

  it("still asks for the current password once the window has passed", async () => {
    const user = await makeClient({ passwordHash: await hashPassword("forgotten-one-1") });
    currentUser = { id: user.id, codeSignInAt: Date.now() - CODE_SIGN_IN_RESET_WINDOW_MS - 1 };

    const res = await put({ newPassword: "remembered-now-2" });
    expect(res.status).toBe(400);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await verifyPassword("forgotten-one-1", after.passwordHash!)).toBe(true);
  });

  it("still asks for the current password after a password sign-in", async () => {
    const user = await makeClient({ passwordHash: await hashPassword("forgotten-one-1") });
    currentUser = { id: user.id };

    expect((await put({ newPassword: "remembered-now-2" })).status).toBe(400);
    expect(
      (await put({ currentPassword: "wrong-guess-3", newPassword: "remembered-now-2" })).status,
    ).toBe(403);
    expect(
      (await put({ currentPassword: "forgotten-one-1", newPassword: "remembered-now-2" })).status,
    ).toBe(200);
  });
});
