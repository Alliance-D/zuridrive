/**
 * Promo codes on the booking fee.
 *
 * A code comes off the fee first, then credit, then money. ZuriDrive pays for
 * the discount: the owner's share does not move. A code that no longer works
 * stops the booking rather than charging more than the renter was shown, and
 * a booking that falls through gives the code back without turning the
 * discount into credit.
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeClient, makeOwner, makeCar, makeSettings, makeAdmin } from "../helpers/factories";
import { feeToCredit, returnUnusedCredit, availableCredit } from "@/lib/booking/fee";
import { checkPromoCode, promoSpentThisMonth } from "@/lib/promo";

let currentUser: { id: string; role?: string } | null = null;

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(async () => (currentUser ? { user: currentUser } : null)),
}));

vi.mock("@/lib/sms", () => ({
  sendSms: vi.fn(async () => ({ success: true })),
  SMS_TEMPLATES: new Proxy({}, { get: () => () => "sms" }),
}));

vi.mock("@/lib/payments", async (orig) => ({
  ...(await orig<typeof import("@/lib/payments")>()),
  paymentsEnabled: () => true,
}));

const { POST: createBooking } = await import("@/app/api/bookings/route");
const { POST: checkRoute } = await import("@/app/api/promo/check/route");

function req(url: string, body: unknown) {
  return new Request(`http://test${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
}

function payload(carId: string, promoCode?: string) {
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
    promoCode,
  };
}

let adminId: string;

async function makeCode(data: Partial<Parameters<typeof prisma.promoCode.create>[0]["data"]> & { code: string }) {
  return prisma.promoCode.create({
    data: {
      discountType: "PERCENT",
      discountValue: 50,
      startsAt: new Date(Date.now() - 864e5),
      createdById: adminId,
      ...data,
    },
  });
}

async function newCar() {
  const { profile } = await makeOwner();
  return makeCar(profile.id);
}

beforeEach(async () => {
  await resetDatabase();
  await makeSettings();
  adminId = (await makeAdmin()).id;
  currentUser = null;
});

afterAll(disconnect);

describe("a booking with a promo code", () => {
  it("takes the discount off the fee only, and records the use", async () => {
    const car = await newCar();
    const client = await makeClient();
    await makeCode({ code: "HALF" });
    currentUser = { id: client.id };

    const res = await createBooking(req("/api/bookings", payload(car.id, "half ")));
    expect(res.status).toBe(200);
    const body = await res.json();

    const booking = await prisma.booking.findUniqueOrThrow({
      where: { id: body.bookingId },
      include: { payments: true, promoRedemption: true },
    });
    const discount = Math.floor(booking.commissionAmount / 2);
    expect(booking.promoDiscount).toBe(discount);
    expect(booking.payments[0].totalAmount).toBe(booking.commissionAmount - discount);
    // The owner's share and what is paid at pickup don't move.
    expect(booking.ownerEarnings).toBe(booking.subtotal - booking.commissionAmount);
    expect(body.dueAtPickup).toBe(booking.subtotal - booking.commissionAmount + booking.depositAmount);
    expect(booking.promoRedemption?.amount).toBe(discount);
    expect((await prisma.promoCode.findUniqueOrThrow({ where: { code: "HALF" } })).usedCount).toBe(1);
  });

  it("takes the code off first, then credit, then charges the rest", async () => {
    const car = await newCar();
    const client = await makeClient();
    await makeCode({ code: "TEN", discountType: "FIXED", discountValue: 1_000 });
    await prisma.renterCredit.create({
      data: { userId: client.id, amount: 500, remaining: 500, reason: "ADMIN", expiresAt: new Date(Date.now() + 9 * 864e5) },
    });
    currentUser = { id: client.id };

    const body = await (await createBooking(req("/api/bookings", payload(car.id, "TEN")))).json();
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: body.bookingId }, include: { payments: true } });
    expect(booking.promoDiscount).toBe(1_000);
    expect(booking.feeCreditApplied).toBe(500);
    expect(booking.payments[0].totalAmount).toBe(booking.commissionAmount - 1_500);
  });

  it("goes straight to the owner when the code covers the whole fee", async () => {
    const car = await newCar();
    const client = await makeClient();
    await makeCode({ code: "FREE", discountValue: 100 });
    currentUser = { id: client.id };

    const body = await (await createBooking(req("/api/bookings", payload(car.id, "FREE")))).json();
    expect(body.status).toBe("AWAITING_OWNER_CONFIRMATION");
    expect(body.feeDue).toBe(0);
  });

  it("refuses a code the person has already used, and books nothing", async () => {
    const client = await makeClient();
    await makeCode({ code: "ONCE" });
    currentUser = { id: client.id };

    expect((await createBooking(req("/api/bookings", payload((await newCar()).id, "ONCE")))).status).toBe(200);
    const res = await createBooking(req("/api/bookings", payload((await newCar()).id, "ONCE")));
    expect(res.status).toBe(409);
    expect((await res.json()).promoReason).toBe("alreadyUsed");
    expect(await prisma.booking.count()).toBe(1);
  });

  it("stops at the most uses in total", async () => {
    await makeCode({ code: "FIRSTONE", maxUses: 1 });
    currentUser = { id: (await makeClient()).id };
    expect((await createBooking(req("/api/bookings", payload((await newCar()).id, "FIRSTONE")))).status).toBe(200);

    currentUser = { id: (await makeClient()).id };
    const res = await createBooking(req("/api/bookings", payload((await newCar()).id, "FIRSTONE")));
    expect((await res.json()).promoReason).toBe("usedUp");
  });

  it("stops once the monthly limit would be passed", async () => {
    await makeSettings({ promoMonthlyCap: 1 });
    await makeCode({ code: "BIG" });
    currentUser = { id: (await makeClient()).id };

    const res = await createBooking(req("/api/bookings", payload((await newCar()).id, "BIG")));
    expect(res.status).toBe(409);
    expect((await res.json()).promoReason).toBe("budget");
    expect(await promoSpentThisMonth()).toBe(0);
  });

  it("refuses codes that ended, haven't started or are switched off", async () => {
    await makeCode({ code: "OLD", endsAt: new Date(Date.now() - 1000) });
    await makeCode({ code: "SOON", startsAt: new Date(Date.now() + 864e5) });
    await makeCode({ code: "OFF", isActive: false });
    const check = (code: string) => checkPromoCode({ code, userId: null, fee: 10_000, currency: "RWF" });
    expect(await check("OLD")).toEqual({ ok: false, reason: "expired" });
    expect(await check("SOON")).toEqual({ ok: false, reason: "notStarted" });
    expect(await check("OFF")).toEqual({ ok: false, reason: "unknown" });
    expect(await check("NOPE")).toEqual({ ok: false, reason: "unknown" });
  });
});

describe("when the booking falls through", () => {
  it("gives the code back and returns credit, if the fee was never paid", async () => {
    const car = await newCar();
    const client = await makeClient();
    await makeCode({ code: "BACK" });
    currentUser = { id: client.id };
    const body = await (await createBooking(req("/api/bookings", payload(car.id, "BACK")))).json();

    await prisma.$transaction((tx) => returnUnusedCredit(tx, body.bookingId));

    const code = await prisma.promoCode.findUniqueOrThrow({ where: { code: "BACK" } });
    expect(code.usedCount).toBe(0);
    const redemption = await prisma.promoRedemption.findUniqueOrThrow({ where: { bookingId: body.bookingId } });
    expect(redemption.reversedAt).not.toBeNull();
    // Usable again by the same person.
    expect((await checkPromoCode({ code: "BACK", userId: client.id, fee: 10_000, currency: "RWF" })).ok).toBe(true);
  });

  it("turns only what was paid into credit, never the discount", async () => {
    const car = await newCar();
    const client = await makeClient();
    await makeCode({ code: "DECLINED" });
    currentUser = { id: client.id };
    const body = await (await createBooking(req("/api/bookings", payload(car.id, "DECLINED")))).json();

    // The renter paid the rest of the fee; then the owner declined.
    await prisma.payment.updateMany({ where: { bookingId: body.bookingId }, data: { status: "CONFIRMED", confirmedAt: new Date() } });
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: body.bookingId } });
    const paid = booking.commissionAmount - booking.promoDiscount;

    const outcome = await prisma.$transaction((tx) =>
      feeToCredit(tx, { ...booking, currency: booking.currency }, "OWNER_DECLINED", { creditExpiryDays: 30 }),
    );
    expect(outcome.creditIssued).toBe(paid);
    expect(await availableCredit(client.id)).toBe(paid);
    expect((await prisma.promoCode.findUniqueOrThrow({ where: { code: "DECLINED" } })).usedCount).toBe(0);
  });
});

describe("first booking only", () => {
  it("is refused once the person has had a trip accepted", async () => {
    const client = await makeClient();
    const car = await newCar();
    await makeCode({ code: "WELCOME", firstBookingOnly: true });
    const check = () => checkPromoCode({ code: "WELCOME", userId: client.id, fee: 10_000, currency: "RWF" });
    expect((await check()).ok).toBe(true);

    currentUser = { id: client.id };
    const body = await (await createBooking(req("/api/bookings", payload(car.id)))).json();
    await prisma.booking.update({ where: { id: body.bookingId }, data: { status: "COMPLETED" } });
    expect(await check()).toEqual({ ok: false, reason: "firstBookingOnly" });
  });
});

describe("POST /api/promo/check", () => {
  it("previews the discount for the car's currency", async () => {
    const car = await newCar();
    await makeCode({ code: "PEEK", discountValue: 10, maxDiscount: 300 });
    const res = await checkRoute(req("/api/promo/check", { code: "peek", fee: 10_000, carId: car.id }));
    expect(await res.json()).toEqual({ ok: true, code: "PEEK", discount: 300 });
  });

  it("is rate limited, so codes can't be guessed", async () => {
    const car = await newCar();
    let last = 200;
    for (let i = 0; i < 21; i++) {
      last = (await checkRoute(req("/api/promo/check", { code: `GUESS${i}`, fee: 10_000, carId: car.id }))).status;
    }
    expect(last).toBe(429);
  });
});
