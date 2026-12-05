/**
 * Cancellation under the booking-fee model.
 *
 * The renter pays ZuriDrive only the booking fee when they send a request, and
 * the owner everything else at pickup. The fee is never refunded in cash:
 *
 *   • owner declines, cancels or doesn't show → the fee becomes credit
 *   • renter cancels before the owner accepts  → the fee becomes credit
 *   • renter cancels after the owner accepts   → the fee is kept
 *   • owner cancels a trip they accepted       → credit, and a strike
 *
 * These call the REAL route handlers. The session is mocked; everything below
 * it is real.
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import {
  makeClient,
  makeOwner,
  makeCar,
  makeAdmin,
  feeBooking,
  makeSettings,
} from "../helpers/factories";

let currentUser: { id: string; role?: string } | null = null;

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(async () => (currentUser ? { user: currentUser } : null)),
}));

// SMS must never fire in tests, and must never fail a cancellation.
vi.mock("@/lib/sms", () => ({
  sendSms: vi.fn(async () => ({ success: true })),
  SMS_TEMPLATES: new Proxy({}, { get: () => () => "sms" }),
}));

const { POST: cancel } = await import("@/app/api/bookings/[id]/cancel/route");
const { POST: confirm } = await import("@/app/api/bookings/[id]/confirm/route");
const { POST: intervene } = await import(
  "@/app/api/admin/bookings/[id]/intervene/route"
);

function req(body: unknown) {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
}

async function setup(opts: Parameters<typeof feeBooking>[2] = {}) {
  const client = await makeClient();
  const owner = await makeOwner();
  const car = await makeCar(owner.profile.id);
  const booking = await feeBooking(car.id, client.id, opts);
  return { client, owner, car, booking };
}

const credits = (userId: string) =>
  prisma.renterCredit.findMany({ where: { userId } });

beforeEach(async () => {
  await resetDatabase();
  await makeSettings();
  currentUser = null;
});

afterAll(disconnect);

describe("the renter cancels", () => {
  it("before the owner accepts: the fee becomes credit", async () => {
    const { client, booking } = await setup({ status: "AWAITING_OWNER_CONFIRMATION" });
    currentUser = { id: client.id };

    const res = await cancel(req({ reason: "plans changed" }), { params: { id: booking.id } });
    expect(res.status).toBe(200);
    expect((await res.json()).creditIssued).toBe(20_000);

    const [credit] = await credits(client.id);
    expect(credit.amount).toBe(20_000);
    expect(credit.remaining).toBe(20_000);
    expect(credit.reason).toBe("RENTER_CANCELLED_EARLY");
    expect(credit.expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * 864e5);
  });

  it("after the owner accepts: the fee is kept", async () => {
    const { client, booking } = await setup({ status: "CONFIRMED" });
    currentUser = { id: client.id };

    const res = await cancel(req({ reason: "found another car" }), { params: { id: booking.id } });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.feeKept).toBe(20_000);
    expect(body.creditIssued).toBe(0);
    expect(await credits(client.id)).toHaveLength(0);
  });

  it("before paying: gives back credit set aside, and voids the waiting payment", async () => {
    const { client, booking } = await setup({
      status: "PENDING_PAYMENT",
      creditApplied: 5_000,
    });
    const credit = await prisma.renterCredit.create({
      data: {
        userId: client.id,
        amount: 5_000,
        remaining: 0,
        reason: "ADMIN",
        expiresAt: new Date(Date.now() + 10 * 864e5),
      },
    });
    await prisma.creditUse.create({
      data: { creditId: credit.id, bookingId: booking.id, amount: 5_000 },
    });
    currentUser = { id: client.id };

    const res = await cancel(req({ reason: "changed my mind" }), { params: { id: booking.id } });
    expect(res.status).toBe(200);

    const after = await prisma.renterCredit.findUniqueOrThrow({ where: { id: credit.id } });
    expect(after.remaining).toBe(5_000);
    // No new credit: nothing was ever paid.
    expect(await credits(client.id)).toHaveLength(1);
    const payments = await prisma.payment.findMany({ where: { bookingId: booking.id } });
    expect(payments.every((p) => p.isVoided)).toBe(true);
  });

  it("gives nothing when the fee was never charged (payments off)", async () => {
    const { client, booking } = await setup({
      status: "AWAITING_OWNER_CONFIRMATION",
      direct: true,
    });
    currentUser = { id: client.id };

    const res = await cancel(req({ reason: "plans changed" }), { params: { id: booking.id } });
    expect(res.status).toBe(200);
    expect(await credits(client.id)).toHaveLength(0);
  });
});

describe("the owner", () => {
  it("declining a request turns the fee into credit", async () => {
    const { client, owner, booking } = await setup({ status: "AWAITING_OWNER_CONFIRMATION" });
    currentUser = { id: owner.user.id, role: "OWNER" };

    const res = await confirm(req({ action: "reject", rejectReason: "car in service" }), {
      params: { id: booking.id },
    });
    expect(res?.status).toBe(200);

    const [credit] = await credits(client.id);
    expect(credit.amount).toBe(20_000);
    expect(credit.reason).toBe("OWNER_DECLINED");
    // Declining is not a strike: they never accepted.
    expect(await prisma.ownerStrike.count()).toBe(0);
  });

  it("cancelling an accepted trip gives credit and a strike", async () => {
    const { client, owner, booking } = await setup({ status: "CONFIRMED" });
    currentUser = { id: owner.user.id, role: "OWNER" };

    const res = await cancel(req({ reason: "I need the car" }), { params: { id: booking.id } });
    expect(res.status).toBe(200);
    expect((await res.json()).ownerStrikes).toBe(1);

    const [credit] = await credits(client.id);
    expect(credit.reason).toBe("OWNER_CANCELLED");
    expect(await prisma.ownerStrike.count({ where: { ownerId: owner.profile.id } })).toBe(1);
  });

  it("is suspended, with cars taken offline, past the strike limit", async () => {
    const client = await makeClient();
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    await prisma.car.update({ where: { id: car.id }, data: { status: "LIVE" } });
    currentUser = { id: owner.user.id, role: "OWNER" };

    for (let i = 0; i < 4; i++) {
      const b = await feeBooking(car.id, client.id, { status: "CONFIRMED" });
      await cancel(req({ reason: "cannot make it" }), { params: { id: b.id } });
    }

    const user = await prisma.user.findUniqueOrThrow({ where: { id: owner.user.id } });
    expect(user.isSuspended).toBe(true);
    const after = await prisma.car.findUniqueOrThrow({ where: { id: car.id } });
    expect(after.status).toBe("SUSPENDED");
  });

  it("an excused strike does not count toward suspension", async () => {
    const client = await makeClient();
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    currentUser = { id: owner.user.id, role: "OWNER" };

    for (let i = 0; i < 3; i++) {
      const b = await feeBooking(car.id, client.id, { status: "CONFIRMED" });
      await cancel(req({ reason: "cannot make it" }), { params: { id: b.id } });
    }
    await prisma.ownerStrike.updateMany({
      where: { ownerId: owner.profile.id },
      data: { excusedAt: new Date(), excuseNote: "breakdown" },
    });
    const b = await feeBooking(car.id, client.id, { status: "CONFIRMED" });
    await cancel(req({ reason: "cannot make it" }), { params: { id: b.id } });

    const user = await prisma.user.findUniqueOrThrow({ where: { id: owner.user.id } });
    expect(user.isSuspended).toBe(false);
  });
});

describe("credit issued from a fee paid partly with credit", () => {
  it("gives back the whole fee, not just the money part", async () => {
    const { client, owner, booking } = await setup({
      status: "AWAITING_OWNER_CONFIRMATION",
      creditApplied: 8_000,
    });
    currentUser = { id: owner.user.id, role: "OWNER" };
    await confirm(req({ action: "reject" }), { params: { id: booking.id } });

    const [credit] = await credits(client.id);
    expect(credit.amount).toBe(20_000);
  });
});

describe("an admin cancels", () => {
  it("as an owner no-show on an active trip: credit and a strike", async () => {
    const { client, owner, booking } = await setup({ status: "ACTIVE" });
    const admin = await makeAdmin();
    currentUser = { id: admin.id, role: "SUPER_ADMIN" };

    const res = await intervene(
      req({ action: "cancel", reason: "Owner never arrived at pickup.", fault: "OWNER_NO_SHOW" }),
      { params: { id: booking.id } },
    );
    expect(res.status).toBe(200);

    const [credit] = await credits(client.id);
    expect(credit.reason).toBe("OWNER_NO_SHOW");
    expect(await prisma.ownerStrike.count({ where: { ownerId: owner.profile.id } })).toBe(1);
  });

  it("an active trip cannot be cancelled for any other reason", async () => {
    const { booking } = await setup({ status: "ACTIVE" });
    const admin = await makeAdmin();
    currentUser = { id: admin.id, role: "SUPER_ADMIN" };

    const res = await intervene(
      req({ action: "cancel", reason: "Just closing this one out.", fault: "NONE" }),
      { params: { id: booking.id } },
    );
    expect(res.status).toBe(409);
  });

  it("at the renter's fault after acceptance keeps the fee", async () => {
    const { client, booking } = await setup({ status: "CONFIRMED" });
    const admin = await makeAdmin();
    currentUser = { id: admin.id, role: "SUPER_ADMIN" };

    await intervene(
      req({ action: "cancel", reason: "Renter asked us to cancel.", fault: "RENTER" }),
      { params: { id: booking.id } },
    );
    expect(await credits(client.id)).toHaveLength(0);
  });
});

describe("safety", () => {
  it("a double cancel issues one credit", async () => {
    const { client, booking } = await setup({ status: "AWAITING_OWNER_CONFIRMATION" });
    currentUser = { id: client.id };

    const [a, b] = await Promise.all([
      cancel(req({ reason: "plans changed" }), { params: { id: booking.id } }),
      cancel(req({ reason: "plans changed" }), { params: { id: booking.id } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await credits(client.id)).toHaveLength(1);
  });

  it("refuses an anonymous caller", async () => {
    const { booking } = await setup();
    const res = await cancel(req({ reason: "plans changed" }), { params: { id: booking.id } });
    expect(res.status).toBe(401);
  });

  it("refuses a stranger", async () => {
    const { booking } = await setup();
    const stranger = await makeClient();
    currentUser = { id: stranger.id };
    const res = await cancel(req({ reason: "plans changed" }), { params: { id: booking.id } });
    expect(res.status).toBe(403);
  });

  it("refuses to cancel a trip already under way", async () => {
    const { client, booking } = await setup({ status: "ACTIVE" });
    currentUser = { id: client.id };
    const res = await cancel(req({ reason: "plans changed" }), { params: { id: booking.id } });
    expect(res.status).toBe(409);
  });
});
