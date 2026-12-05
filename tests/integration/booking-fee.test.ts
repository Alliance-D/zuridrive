/**
 * Paying the booking fee, and spending credit on it.
 *
 * With online payments on, a booking request charges only the fee (the
 * commission), less any credit the renter has. Credit that covers the whole
 * fee sends the request straight to the owner with nothing to pay.
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeClient, makeOwner, makeCar, makeSettings } from "../helpers/factories";
import { applyCredit, availableCredit, feeDueOnline, rentalDueAtPickup } from "@/lib/booking/fee";

let currentUser: { id: string; role?: string } | null = null;

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(async () => (currentUser ? { user: currentUser } : null)),
}));

vi.mock("@/lib/sms", () => ({
  sendSms: vi.fn(async () => ({ success: true })),
  SMS_TEMPLATES: new Proxy({}, { get: () => () => "sms" }),
}));

// Payments switched on, without a real provider behind them.
vi.mock("@/lib/payments", async (orig) => ({
  ...(await orig<typeof import("@/lib/payments")>()),
  paymentsEnabled: () => true,
}));

const { POST: createBooking } = await import("@/app/api/bookings/route");

function req(body: unknown) {
  return new Request("http://test/api/bookings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
}

function payload(carId: string) {
  return {
    carId,
    rentalType: "PER_DAY",
    tripScope: "IN_CITY",
    startDate: new Date(Date.now() + 7 * 864e5).toISOString(),
    endDate: new Date(Date.now() + 10 * 864e5).toISOString(),
    withDriver: false,
    deliveryFee: 0,
    clientName: "Renter",
    clientPhone: "+250788000111",
    licenceAttested: true,
    acceptTerms: true,
    paymentMethod: "MTN_MOMO",
  };
}

async function giveCredit(userId: string, amount: number, daysLeft: number) {
  return prisma.renterCredit.create({
    data: {
      userId,
      amount,
      remaining: amount,
      reason: "OWNER_DECLINED",
      expiresAt: new Date(Date.now() + daysLeft * 864e5),
    },
  });
}

beforeEach(async () => {
  await resetDatabase();
  await makeSettings();
  currentUser = null;
});

afterAll(disconnect);

describe("a booking request", () => {
  it("charges only the fee, and creates no held deposit", async () => {
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const client = await makeClient();
    currentUser = { id: client.id };

    const res = await createBooking(req(payload(car.id)));
    expect(res.status).toBe(200);
    const body = await res.json();

    const booking = await prisma.booking.findUniqueOrThrow({
      where: { id: body.bookingId },
      include: { payments: true, deposit: true },
    });
    expect(booking.status).toBe("PENDING_PAYMENT");
    expect(booking.deposit).toBeNull();
    expect(booking.payments[0].totalAmount).toBe(booking.commissionAmount);
    expect(booking.payments[0].depositAmount).toBe(0);
    expect(body.feeDue).toBe(booking.commissionAmount);
    expect(body.dueAtPickup).toBe(
      booking.subtotal - booking.commissionAmount + booking.depositAmount,
    );
  });

  it("spends credit first, and charges the rest", async () => {
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const client = await makeClient();
    await giveCredit(client.id, 1_000, 10);
    currentUser = { id: client.id };

    const body = await (await createBooking(req(payload(car.id)))).json();
    const booking = await prisma.booking.findUniqueOrThrow({
      where: { id: body.bookingId },
      include: { payments: true },
    });
    expect(booking.feeCreditApplied).toBe(1_000);
    expect(booking.payments[0].totalAmount).toBe(booking.commissionAmount - 1_000);
    expect(await availableCredit(client.id)).toBe(0);
  });

  it("goes straight to the owner when credit covers the whole fee", async () => {
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const client = await makeClient();
    await giveCredit(client.id, 10_000_000, 10);
    currentUser = { id: client.id };

    const body = await (await createBooking(req(payload(car.id)))).json();
    expect(body.status).toBe("AWAITING_OWNER_CONFIRMATION");
    expect(body.feeDue).toBe(0);
  });
});

describe("applyCredit", () => {
  it("spends the credit that expires first, and ignores expired credit", async () => {
    const client = await makeClient();
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const later = await giveCredit(client.id, 5_000, 20);
    const sooner = await giveCredit(client.id, 3_000, 2);
    const expired = await giveCredit(client.id, 9_000, -1);
    const booking = await prisma.booking.create({
      data: {
        carId: car.id,
        clientId: client.id,
        rentalType: "PER_DAY",
        startDate: new Date(),
        endDate: new Date(),
        totalDays: 1,
        baseRatePerDay: 1,
        baseAmount: 1,
        subtotal: 1,
        commissionAmount: 4_000,
        ownerEarnings: 0,
      },
    });

    const applied = await prisma.$transaction((tx) =>
      applyCredit(tx, { userId: client.id, bookingId: booking.id, fee: 4_000, currency: "RWF" }),
    );
    expect(applied).toBe(4_000);

    const get = (id: string) => prisma.renterCredit.findUniqueOrThrow({ where: { id } });
    expect((await get(sooner.id)).remaining).toBe(0);
    expect((await get(later.id)).remaining).toBe(4_000);
    expect((await get(expired.id)).remaining).toBe(9_000);
  });
});

describe("the split", () => {
  it("the renter pays the owner the rental less the fee, plus the deposit", () => {
    const b = { subtotal: 100_000, commissionAmount: 20_000, depositAmount: 50_000, feeCreditApplied: 5_000 };
    expect(feeDueOnline(b)).toBe(15_000);
    expect(rentalDueAtPickup(b)).toBe(80_000);
  });
});
