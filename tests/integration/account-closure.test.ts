/**
 * Closing your own account.
 *
 * The privacy policy promises it. What has to hold: the person is erased, the
 * ledger is not, a stray tap on an unattended phone is not enough, and nobody
 * can vanish halfway through a trip or before being paid.
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeClient, makeOwner, makeCar, makeAdmin, paidBooking, makeSettings } from "../helpers/factories";
import { hashPassword } from "@/lib/auth";

let currentUser: { id: string; codeSignInAt?: number } | null = null;

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(async () =>
    currentUser ? { user: currentUser } : null,
  ),
}));

const { DELETE } = await import("@/app/api/me/route");

function close(body: unknown = {}) {
  return DELETE(
    new NextRequest("http://localhost/api/me", { method: "DELETE", body: JSON.stringify(body) }),
  );
}

beforeEach(async () => {
  await resetDatabase();
  await makeSettings();
  currentUser = null;
});
afterAll(disconnect);

describe("DELETE /api/me", () => {
  it("erases the person and keeps their finished bookings", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    const client = await makeClient({
      email: "renter@example.rw",
      passwordHash: await hashPassword("my-password-1"),
    });
    const booking = await paidBooking(car.id, client.id, { status: "COMPLETED" });
    currentUser = { id: client.id };

    const res = await close({ password: "my-password-1" });
    expect(res.status).toBe(200);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: client.id } });
    expect(after.name).toBe("Deleted user");
    expect(after.phone).not.toBe(client.phone);
    expect(after.email).toBeNull();
    expect(after.passwordHash).toBeNull();
    expect(after.isSuspended).toBe(true);
    expect(after.sessionsValidFrom).not.toBeNull();
    // The ledger stays whole.
    expect(await prisma.booking.findUnique({ where: { id: booking.id } })).not.toBeNull();
  });

  it("asks for the password", async () => {
    const client = await makeClient({ passwordHash: await hashPassword("my-password-1") });
    currentUser = { id: client.id };

    expect((await close()).status).toBe(403);
    expect((await close({ password: "wrong-one-22" })).status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: client.id } })).isSuspended).toBe(false);
  });

  it("accepts a fresh code sign-in instead of the password", async () => {
    const client = await makeClient({ passwordHash: await hashPassword("my-password-1") });
    currentUser = { id: client.id, codeSignInAt: Date.now() };

    expect((await close()).status).toBe(200);
  });

  it("refuses while a trip is still open", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    const client = await makeClient();
    await paidBooking(car.id, client.id, { status: "CONFIRMED" });
    currentUser = { id: client.id };

    expect((await close()).status).toBe(409);
  });

  it("refuses an owner with a trip open on one of their cars", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    const client = await makeClient();
    await paidBooking(car.id, client.id, { status: "ACTIVE" });
    currentUser = { id: owner.user.id };

    expect((await close()).status).toBe(409);
  });

  it("takes a departing owner's cars off the site and erases payout details", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    await prisma.carOwnerProfile.update({
      where: { id: owner.profile.id },
      data: { momoNumber: "+250788999000", bankAccountNumber: "123456" },
    });
    currentUser = { id: owner.user.id };

    expect((await close()).status).toBe(200);

    expect((await prisma.car.findUniqueOrThrow({ where: { id: car.id } })).isActive).toBe(false);
    const profile = await prisma.carOwnerProfile.findUniqueOrThrow({ where: { id: owner.profile.id } });
    expect(profile.momoNumber).toBeNull();
    expect(profile.bankAccountNumber).toBeNull();
  });

  it("will not close an admin account", async () => {
    const admin = await makeAdmin("SUPER_ADMIN");
    currentUser = { id: admin.id };

    expect((await close()).status).toBe(403);
  });
});
