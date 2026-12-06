/**
 * An owner's availability: open weekdays and blocked days.
 *
 * Before this, owners could set a minimum trip length and nothing else; the
 * AvailabilityBlock table existed but nothing wrote to it. These tests cover
 * the owner's endpoint (who may change a calendar, what can be blocked) and
 * the booking-side check that enforces it.
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeOwner, makeCar, makeClient, makeSettings } from "../helpers/factories";
import { checkCarAvailability } from "@/lib/booking/availability";
import { WEEKENDS, dayKey } from "@/lib/booking/weekdays";

let currentUser: { id: string } | null = null;

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(async () => (currentUser ? { user: currentUser } : null)),
}));

const { POST, PATCH, GET } = await import("@/app/api/cars/[id]/availability/route");

const req = (method: string, body?: unknown) =>
  new NextRequest("http://localhost/api/cars/x/availability", {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** A Kigali day key n days from today. */
const inDays = (n: number) => dayKey(new Date(Date.now() + n * 86_400_000));
/** The next Saturday at least a week away, as a Kigali day key. */
function nextSaturday(): string {
  for (let n = 7; n < 14; n++) {
    const k = inDays(n);
    if (new Date(`${k}T12:00:00Z`).getUTCDay() === 6) return k;
  }
  throw new Error("unreachable");
}
const at = (key: string, hhmm: string) => new Date(`${key}T${hhmm}:00+02:00`);
const plus = (key: string, n: number) =>
  dayKey(new Date(new Date(`${key}T12:00:00+02:00`).getTime() + n * 86_400_000));

beforeEach(async () => {
  await resetDatabase();
  await makeSettings();
  currentUser = null;
});
afterAll(disconnect);

describe("who can change a car's calendar", () => {
  it("refuses someone signed out", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    const res = await POST(req("POST", { day: inDays(3), blocked: true }), { params: { id: car.id } });
    expect(res.status).toBe(401);
  });

  it("refuses another owner", async () => {
    const owner = await makeOwner();
    const other = await makeOwner();
    const car = await makeCar(owner.profile.id);
    currentUser = { id: other.user.id };
    const res = await POST(req("POST", { day: inDays(3), blocked: true }), { params: { id: car.id } });
    expect(res.status).toBe(403);
    expect(await prisma.availabilityBlock.count()).toBe(0);
  });
});

describe("blocking days", () => {
  it("blocks and unblocks a single day", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    currentUser = { id: owner.user.id };
    const day = inDays(5);

    expect((await POST(req("POST", { day, blocked: true }), { params: { id: car.id } })).status).toBe(200);
    expect(await prisma.availabilityBlock.count({ where: { carId: car.id } })).toBe(1);

    // Blocking twice doesn't stack.
    await POST(req("POST", { day, blocked: true }), { params: { id: car.id } });
    expect(await prisma.availabilityBlock.count({ where: { carId: car.id } })).toBe(1);

    const blocked = await checkCarAvailability(car.id, at(day, "09:00"), at(plus(day, 1), "09:00"));
    expect(blocked).toMatchObject({ available: false, reason: "OWNER_BLOCKED" });

    await POST(req("POST", { day, blocked: false }), { params: { id: car.id } });
    expect(await prisma.availabilityBlock.count({ where: { carId: car.id } })).toBe(0);
  });

  it("unblocking one day of an older multi-day block keeps the others", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    currentUser = { id: owner.user.id };
    const first = inDays(5);
    await prisma.availabilityBlock.create({
      data: { carId: car.id, startDate: at(first, "00:00"), endDate: at(plus(first, 2), "23:59") },
    });

    await POST(req("POST", { day: plus(first, 1), blocked: false }), { params: { id: car.id } });

    const left = await prisma.availabilityBlock.findMany({ where: { carId: car.id } });
    expect(left.map((b) => dayKey(b.startDate)).sort()).toEqual([first, plus(first, 2)]);
  });

  it("won't block a booked day", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    const client = await makeClient();
    const day = inDays(6);
    await prisma.booking.create({
      data: {
        reference: `ZD-AV-${Date.now()}`,
        carId: car.id, clientId: client.id,
        rentalType: "PER_DAY", tripScope: "IN_CITY",
        startDate: at(day, "09:00"), endDate: at(plus(day, 2), "09:00"),
        totalDays: 2, status: "CONFIRMED",
        baseRatePerDay: 50_000, baseAmount: 100_000, driverTotal: 0, deliveryFee: 0,
        subtotal: 100_000, commissionRate: 20, commissionAmount: 20_000, ownerEarnings: 80_000,
        depositAmount: 0, licenceAttestedAt: new Date(),
      },
    });
    currentUser = { id: owner.user.id };
    const res = await POST(req("POST", { day: plus(day, 1), blocked: true }), { params: { id: car.id } });
    expect(res.status).toBe(409);
  });

  it("won't change a past day", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    currentUser = { id: owner.user.id };
    const res = await POST(req("POST", { day: inDays(-2), blocked: true }), { params: { id: car.id } });
    expect(res.status).toBe(400);
  });
});

describe("open weekdays", () => {
  it("a weekends-only car takes a weekend trip and refuses one that runs into Monday", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    currentUser = { id: owner.user.id };
    const res = await PATCH(req("PATCH", { availableWeekdays: WEEKENDS }), { params: { id: car.id } });
    expect(res.status).toBe(200);

    const sat = nextSaturday();
    const ok = await checkCarAvailability(car.id, at(sat, "09:00"), at(plus(sat, 1), "18:00"));
    expect(ok.available).toBe(true);

    const intoMonday = await checkCarAvailability(car.id, at(sat, "09:00"), at(plus(sat, 2), "09:00"));
    expect(intoMonday).toMatchObject({ available: false, reason: "CLOSED_WEEKDAY" });
  });

  it("won't close every day", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    currentUser = { id: owner.user.id };
    const res = await PATCH(req("PATCH", { availableWeekdays: 0 }), { params: { id: car.id } });
    expect(res.status).toBe(400);
  });

  it("tells the renter's calendar which days are unavailable, without saying why", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    const client = await makeClient();
    const blockedDay = inDays(4);
    const tripStart = inDays(8);
    await prisma.availabilityBlock.create({
      data: { carId: car.id, startDate: at(blockedDay, "00:00"), endDate: at(blockedDay, "23:59") },
    });
    await prisma.booking.create({
      data: {
        reference: `ZD-AV-${Date.now()}`,
        carId: car.id, clientId: client.id,
        rentalType: "PER_DAY", tripScope: "IN_CITY",
        startDate: at(tripStart, "12:00"), endDate: at(plus(tripStart, 2), "12:00"),
        totalDays: 2, status: "CONFIRMED",
        baseRatePerDay: 50_000, baseAmount: 100_000, driverTotal: 0, deliveryFee: 0,
        subtotal: 100_000, commissionRate: 20, commissionAmount: 20_000, ownerEarnings: 80_000,
        depositAmount: 0, licenceAttestedAt: new Date(),
      },
    });

    const body = await (await GET(req("GET"), { params: { id: car.id } })).json();
    // Pickup and return days of the booking are both taken.
    expect(body.unavailable).toEqual([blockedDay, tripStart, plus(tripStart, 1), plus(tripStart, 2)]);
    // Nothing says which days are someone's trip, or when it starts.
    expect(body).not.toHaveProperty("blocked");
    expect(JSON.stringify(body)).not.toMatch(/BOOKED|OWNER_BLOCKED|T\d\d:/);
  });

  it("tells the date picker which weekdays are open", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    await prisma.car.update({ where: { id: car.id }, data: { availableWeekdays: WEEKENDS } });
    const res = await GET(req("GET"), { params: { id: car.id } });
    expect((await res.json()).availableWeekdays).toBe(WEEKENDS);
  });
});

describe("notice needed before pickup", () => {
  it("refuses a pickup sooner than the owner's notice, and accepts one after it", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    currentUser = { id: owner.user.id };
    const res = await PATCH(req("PATCH", { minNoticeHours: 24 }), { params: { id: car.id } });
    expect(res.status).toBe(200);

    const HOUR = 3_600_000;
    const soon = new Date(Date.now() + 5 * HOUR);
    const tooSoon = await checkCarAvailability(car.id, soon, new Date(soon.getTime() + 48 * HOUR));
    expect(tooSoon).toMatchObject({ available: false, reason: "NOTICE_TOO_SHORT" });

    const later = new Date(Date.now() + 30 * HOUR);
    const fine = await checkCarAvailability(car.id, later, new Date(later.getTime() + 48 * HOUR));
    expect(fine.available).toBe(true);
  });

  it("only accepts the offered notice options", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    currentUser = { id: owner.user.id };
    const res = await PATCH(req("PATCH", { minNoticeHours: 5 }), { params: { id: car.id } });
    expect(res.status).toBe(400);
  });

  it("tells the date picker how much notice is needed", async () => {
    const owner = await makeOwner();
    const car = await makeCar(owner.profile.id);
    await prisma.car.update({ where: { id: car.id }, data: { minNoticeHours: 3 } });
    const res = await GET(req("GET"), { params: { id: car.id } });
    expect((await res.json()).minNoticeHours).toBe(3);
  });
});
