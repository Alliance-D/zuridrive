/**
 * Owner ranking, the Free plan and owner accounts made by an admin.
 *
 *   - Response time updates when an owner answers and when a request lapses.
 *   - The nightly job scores owners, stores the search rank with the plan's
 *     boost, hands out badges at most monthly, and features a new Top Owner.
 *   - Search only uses the score when the admin turns it on.
 *   - Owner promotions can reach Top Owners first.
 *   - An owner can choose the Free plan, unless a paid plan is running.
 *   - A Super Admin can create an owner account; the owner must accept the
 *     terms when choosing their own password.
 */
import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeClient, makeAdmin, makeOwner, makeCar, feeBooking, makeSettings, makePlans, phone } from "../helpers/factories";
import { hashPassword } from "@/lib/auth";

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

// The expiry job reads its secret when the module loads.
process.env.CRON_SECRET ??= "test-cron-secret";

const { POST: confirmBooking } = await import("@/app/api/bookings/[id]/confirm/route");
const { GET: expiryCron } = await import("@/app/api/cron/auto-confirm/route");
const { GET: scoreCron } = await import("@/app/api/cron/owner-scores/route");
const { POST: chooseFree } = await import("@/app/api/owner/subscription/free/route");
const { POST: createOwner } = await import("@/app/api/admin/users/route");
const { PUT: changePassword } = await import("@/app/api/me/password/route");
const { runOwnerScoreJob } = await import("@/lib/owner-score");
const { withOwnerScore } = await import("@/lib/search-order");
const { promotionsFor } = await import("@/lib/promotions");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function req(url: string, body?: unknown, method = "POST", headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.30", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const cronReq = (path: string) => req(path, undefined, "GET", { authorization: `Bearer ${process.env.CRON_SECRET}` });

/** A request waiting for the owner, made `hoursAgo` hours ago. */
async function waitingRequest(carId: string, clientId: string, hoursAgo: number) {
  const b = await feeBooking(carId, clientId, { status: "AWAITING_OWNER_CONFIRMATION" });
  const at = new Date(Date.now() - hoursAgo * HOUR);
  return prisma.booking.update({ where: { id: b.id }, data: { createdAt: at, paymentConfirmedAt: at } });
}

/** A finished trip with the owner's photos and a review. */
async function completedTrip(carId: string, clientId: string, ownerUserId: string, rating: number) {
  const b = await feeBooking(carId, clientId, { status: "COMPLETED" });
  const asked = new Date(Date.now() - 10 * DAY);
  await prisma.booking.update({
    where: { id: b.id },
    data: {
      createdAt: asked,
      paymentConfirmedAt: asked,
      ownerConfirmedAt: new Date(asked.getTime() + 10 * 60000),
      startDate: new Date(Date.now() - 8 * DAY),
      endDate: new Date(Date.now() - 6 * DAY),
      conditionPhotos: {
        create: [
          { uploadedById: ownerUserId, isPreTrip: true, url: "https://res.cloudinary.com/x/a.jpg", publicId: "a" },
          { uploadedById: ownerUserId, isPreTrip: false, url: "https://res.cloudinary.com/x/b.jpg", publicId: "b" },
        ],
      },
    },
  });
  await prisma.review.create({
    data: {
      bookingId: b.id,
      carId,
      clientId,
      cleanlinessRating: rating,
      comfortRating: rating,
      valueRating: rating,
      communicationRating: rating,
      overallRating: rating,
    },
  });
  return b;
}

beforeEach(async () => {
  await resetDatabase();
  await makeSettings();
  currentUser = null;
  delete process.env.AT_API_KEY;
  delete process.env.AT_USERNAME;
});
afterAll(async () => {
  await disconnect();
});

describe("response time", () => {
  it("updates when the owner accepts a request", async () => {
    const { user, profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const client = await makeClient();
    const booking = await waitingRequest(car.id, client.id, 2);

    currentUser = { id: user.id, role: "OWNER" };
    const res = await confirmBooking(req(`/api/bookings/${booking.id}/confirm`, { action: "accept" }), { params: { id: booking.id } });
    expect(res!.status).toBe(200);

    const after = await prisma.carOwnerProfile.findUniqueOrThrow({ where: { id: profile.id } });
    expect(after.avgResponseTimeMinutes).toBeGreaterThanOrEqual(119);
    expect(after.avgResponseTimeMinutes).toBeLessThanOrEqual(121);
  });

  it("marks a lapsed request and counts it as the whole window", async () => {
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const client = await makeClient();
    const booking = await waitingRequest(car.id, client.id, 6);

    const res = await expiryCron(cronReq("/api/cron/auto-confirm"));
    expect(res.status).toBe(200);

    const lapsed = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(lapsed.status).toBe("CANCELLED");
    expect(lapsed.requestExpiredAt).not.toBeNull();
    const after = await prisma.carOwnerProfile.findUniqueOrThrow({ where: { id: profile.id } });
    expect(after.avgResponseTimeMinutes).toBeGreaterThanOrEqual(6 * 60 - 1);
  });

  it("will not turn a request that just lapsed into a trip", async () => {
    const { user, profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const client = await makeClient();
    const booking = await waitingRequest(car.id, client.id, 1);
    // The expiry job got there first, after the owner's page loaded.
    await prisma.booking.update({
      where: { id: booking.id },
      data: { status: "CANCELLED", cancelledAt: new Date(), requestExpiredAt: new Date() },
    });

    currentUser = { id: user.id, role: "OWNER" };
    const res = await confirmBooking(req(`/api/bookings/${booking.id}/confirm`, { action: "accept" }), { params: { id: booking.id } });
    expect(res!.status).toBe(400);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("CANCELLED");
  });
});

describe("nightly owner score job", () => {
  it("is refused without the cron secret", async () => {
    const res = await scoreCron(req("/api/cron/owner-scores", undefined, "GET"));
    expect(res.status).toBe(401);
  });

  it("scores owners, stores the plan boost and makes the best owner a featured Top Owner", async () => {
    const great = await makeOwner();
    const greatCar = await makeCar(great.profile.id);
    const fresh = await makeOwner();
    await makeCar(fresh.profile.id);
    const client = await makeClient();
    for (let i = 0; i < 4; i++) await completedTrip(greatCar.id, client.id, great.user.id, 5);
    await prisma.carOwnerProfile.update({ where: { id: great.profile.id }, data: { searchPriority: 1 } });

    const res = await scoreCron(cronReq("/api/cron/owner-scores"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.owners).toBe(2);

    const g = await prisma.carOwnerProfile.findUniqueOrThrow({ where: { id: great.profile.id } });
    const f = await prisma.carOwnerProfile.findUniqueOrThrow({ where: { id: fresh.profile.id } });
    expect(g.score!).toBeGreaterThan(f.score!);
    expect(g.rankScore).toBeCloseTo(g.score! + 10, 5);
    expect(f.rankScore).toBeCloseTo(f.score!, 5);
    expect(g.avgResponseTimeMinutes).toBe(10);
    expect(g.tier).toBe("TOP");
    expect(f.tier).toBe("NONE");
    expect(g.perkFeaturedUntil!.getTime()).toBeGreaterThan(Date.now() + 2 * DAY);
    expect((await prisma.car.findUniqueOrThrow({ where: { id: greatCar.id } })).isFeatured).toBe(true);
    expect(g.scoreBreakdown).toMatchObject({ tip: expect.any(String) });
  });

  it("only re-checks a badge once a month", async () => {
    const { profile } = await makeOwner();
    await makeCar(profile.id);
    const lastWeek = new Date(Date.now() - 7 * DAY);
    await prisma.carOwnerProfile.update({ where: { id: profile.id }, data: { tier: "TOP", tierUpdatedAt: lastWeek } });

    await runOwnerScoreJob();
    const kept = await prisma.carOwnerProfile.findUniqueOrThrow({ where: { id: profile.id } });
    expect(kept.tier).toBe("TOP");
    expect(kept.score).not.toBeNull();

    await prisma.carOwnerProfile.update({ where: { id: profile.id }, data: { tierUpdatedAt: new Date(Date.now() - 30 * DAY) } });
    await runOwnerScoreJob();
    expect((await prisma.carOwnerProfile.findUniqueOrThrow({ where: { id: profile.id } })).tier).toBe("NONE");
  });
});

describe("search order", () => {
  it("sorts by owner score only when the admin turns it on", async () => {
    const low = await makeOwner();
    const high = await makeOwner();
    const lowCar = await makeCar(low.profile.id, { publishedAt: new Date() });
    const highCar = await makeCar(high.profile.id, { publishedAt: new Date(Date.now() - DAY) });
    await prisma.carOwnerProfile.update({ where: { id: low.profile.id }, data: { rankScore: 60 } });
    await prisma.carOwnerProfile.update({ where: { id: high.profile.id }, data: { rankScore: 90 } });

    const ids = async (on: boolean) =>
      (
        await prisma.car.findMany({
          where: { id: { in: [lowCar.id, highCar.id] } },
          orderBy: withOwnerScore(on, [], [{ publishedAt: "desc" }]),
          select: { id: true },
        })
      ).map((c) => c.id);

    expect(await ids(false)).toEqual([lowCar.id, highCar.id]);
    expect(await ids(true)).toEqual([highCar.id, lowCar.id]);
  });
});

describe("promotions for Top Owners first", () => {
  it("shows an early owner promotion to Top Owners only until its date", async () => {
    const admin = await makeAdmin();
    const top = await makeOwner();
    const other = await makeOwner();
    await prisma.carOwnerProfile.update({ where: { id: top.profile.id }, data: { tier: "TOP" } });
    const promo = await prisma.promotion.create({
      data: {
        name: "Early",
        placement: "BANNER",
        audience: "OWNERS",
        titleEn: "Owners offer",
        titleRw: "Poromosiyo",
        startsAt: new Date(Date.now() - HOUR),
        topOwnersFirstUntil: new Date(Date.now() + 2 * DAY),
        createdById: admin.id,
      },
    });

    const seen = async (userId: string, now?: Date) =>
      (await promotionsFor({ page: "owners", locale: "en", user: { id: userId, role: "OWNER" }, now })).banner?.id ?? null;

    expect(await seen(top.user.id)).toBe(promo.id);
    expect(await seen(other.user.id)).toBeNull();
    expect(await seen(other.user.id, new Date(Date.now() + 3 * DAY))).toBe(promo.id);
  });
});

describe("Free plan", () => {
  it("records the choice so the plan step is done", async () => {
    const { user, profile } = await makeOwner();
    currentUser = { id: user.id, role: "OWNER" };
    const res = await chooseFree();
    expect(res.status).toBe(200);
    expect((await prisma.carOwnerProfile.findUniqueOrThrow({ where: { id: profile.id } })).freePlanChosenAt).not.toBeNull();
  });

  it("is refused while a paid plan is running", async () => {
    const { user, profile } = await makeOwner();
    const { pro } = await makePlans();
    await prisma.ownerSubscription.create({
      data: {
        ownerId: profile.id,
        planId: pro.id,
        status: "ACTIVE",
        startedAt: new Date(),
        expiresAt: new Date(Date.now() + 20 * DAY),
        pricePaid: pro.priceMonthly,
      },
    });
    currentUser = { id: user.id, role: "OWNER" };
    const res = await chooseFree();
    expect(res.status).toBe(409);
    expect((await prisma.carOwnerProfile.findUniqueOrThrow({ where: { id: profile.id } })).freePlanChosenAt).toBeNull();
  });
});

describe("owner accounts created by an admin", () => {
  it("lets a Super Admin create a business owner with a temporary password", async () => {
    const admin = await makeAdmin("SUPER_ADMIN");
    currentUser = { id: admin.id, role: "SUPER_ADMIN" };
    const res = await createOwner(
      req("/api/admin/users", { name: "Jean Mugabo", phone: "0788123450", ownerType: "COMPANY", businessName: "Kigali Fleet Ltd" }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.temporaryPassword).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/i);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: body.userId }, include: { carOwnerProfile: true } });
    expect(user.phone).toBe("+250788123450");
    expect(user.role).toBe("OWNER");
    expect(user.mustChangePassword).toBe(true);
    expect(user.termsAcceptedAt).toBeNull();
    expect(user.carOwnerProfile?.ownerType).toBe("COMPANY");
    expect(user.carOwnerProfile?.businessName).toBe("Kigali Fleet Ltd");
    expect(await prisma.adminAction.count({ where: { actionType: "OWNER_ACCOUNT_CREATED", targetUserId: user.id } })).toBe(1);
  });

  it("is for Super Admins only", async () => {
    const sub = await makeAdmin("SUB_ADMIN");
    currentUser = { id: sub.id, role: "SUB_ADMIN" };
    const res = await createOwner(req("/api/admin/users", { name: "Someone", phone: "0788123451", ownerType: "INDIVIDUAL" }));
    expect(res.status).toBe(403);
  });

  it("points to the existing account when the number is taken", async () => {
    const admin = await makeAdmin("SUPER_ADMIN");
    const existing = await makeClient({ phone: "+250788123452" });
    currentUser = { id: admin.id, role: "SUPER_ADMIN" };
    const res = await createOwner(req("/api/admin/users", { name: "Someone", phone: "0788 123 452", ownerType: "INDIVIDUAL" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "PHONE_TAKEN", userId: existing.id });
  });

  it("makes the owner accept the terms when choosing their own password", async () => {
    const owner = await prisma.user.create({
      data: { phone: phone(), name: "New Owner", role: "OWNER", passwordHash: await hashPassword("TEMP-PASS-WORD"), mustChangePassword: true },
    });
    currentUser = { id: owner.id, role: "OWNER" };

    const without = await changePassword(
      req("/api/me/password", { currentPassword: "TEMP-PASS-WORD", newPassword: "MyOwnPass#2027" }, "PUT"),
    );
    expect(without.status).toBe(400);
    expect(await without.json()).toMatchObject({ code: "TERMS_REQUIRED" });

    const ok = await changePassword(
      req("/api/me/password", { currentPassword: "TEMP-PASS-WORD", newPassword: "MyOwnPass#2027", acceptTerms: true }, "PUT"),
    );
    expect(ok.status).toBe(200);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(after.mustChangePassword).toBe(false);
    expect(after.termsAcceptedAt).not.toBeNull();
    expect(after.termsVersion).not.toBeNull();
  });
});
