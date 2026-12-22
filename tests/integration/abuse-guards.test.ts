/**
 * The guards added after the December security review. Each test plays the
 * attack it was found with and checks it is now stopped:
 *
 *   - guessing a sign-in code, by bursts of simultaneous guesses or by asking
 *     for new codes to reset the counter
 *   - a rate limit that let a burst of simultaneous requests all through
 *   - booking in someone else's name by typing their phone number, or
 *     without an account at all
 *   - flooding cars with requests that hold their dates
 *   - skipping an owner's delivery fee
 *   - unanswered requests confirming themselves
 *   - a suspended or demoted account keeping its session
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeClient, makeOwner, makeCar, makeSettings, makeAdmin } from "../helpers/factories";

process.env.CRON_SECRET = "test-cron-secret";


let currentUser: { id: string; role?: string } | null = null;
let smsWorks = true;

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(async () => (currentUser ? { user: currentUser } : null)),
}));

vi.mock("@/lib/sms", () => ({
  sendSms: vi.fn(async () => ({ success: true })),
  sendOtpSms: vi.fn(async () => (smsWorks ? { success: true } : { success: false, error: "down" })),
  generateOtp: vi.fn(() => "123456"),
  SMS_TEMPLATES: new Proxy({}, { get: () => () => "sms" }),
}));

const { checkOtp, issueOtp, OTP_HOURLY_FAILURES } = await import("@/lib/otp");
const { rateLimit } = await import("@/lib/rate-limit");
const { POST: createBooking } = await import("@/app/api/bookings/route");
const { GET: expireRequests } = await import("@/app/api/cron/auto-confirm/route");
const { authOptions } = await import("@/lib/auth-options");

function bookingReq(body: unknown, ip = "203.0.113.10") {
  return new Request("http://test/api/bookings", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
}

function payload(carId: string, extra: Record<string, unknown> = {}, dayOffset = 7) {
  return {
    carId,
    tripScope: "IN_CITY",
    startDate: new Date(Date.now() + dayOffset * 864e5).toISOString(),
    endDate: new Date(Date.now() + (dayOffset + 2) * 864e5).toISOString(),
    withDriver: false,
    clientName: "Guest Renter",
    clientPhone: "0788555111",
    licenceAttested: true,
    acceptTerms: true,
    paymentMethod: "MTN_MOMO",
    ...extra,
  };
}

async function userWithCode(code = "123456") {
  return makeClient({
    otpCode: code,
    otpExpiresAt: new Date(Date.now() + 5 * 60_000),
    otpAttempts: 0,
  });
}

beforeEach(async () => {
  await resetDatabase();
  await makeSettings();
  currentUser = null;
  smsWorks = true;
  delete process.env.AT_API_KEY;
  delete process.env.AT_USERNAME;
});

afterAll(disconnect);

// ---------------------------------------------------------------------------

describe("sign-in code guessing", () => {
  it("counts every guess in a simultaneous burst, then locks", async () => {
    const user = await userWithCode();

    const guesses = Array.from({ length: 30 }, (_, i) =>
      checkOtp(user.phone!, String(200000 + i)),
    );
    const results = await Promise.all(guesses);

    // Only three guesses were ever compared; the rest were refused unread.
    expect(results.filter((r) => !r.ok && r.reason === "INVALID").length).toBeLessThanOrEqual(2);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.otpLockedUntil!.getTime()).toBeGreaterThan(Date.now());
    // The code went with the lockout, so the real one no longer works.
    expect((await checkOtp(user.phone!, "123456")).ok).toBe(false);
  });

  it("does not lift a lockout when a new code is asked for", async () => {
    const user = await userWithCode();
    for (const g of ["111111", "222222", "333333"]) await checkOtp(user.phone!, g);

    const locked = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const issued = await issueOtp(locked);
    expect(issued.ok).toBe(false);
    if (!issued.ok) expect(issued.reason).toBe("LOCKED");
  });

  it("keeps the wrong-guess count across new codes", async () => {
    const user = await userWithCode();
    await checkOtp(user.phone!, "111111");
    await checkOtp(user.phone!, "222222");

    const fresh = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect((await issueOtp(fresh)).ok).toBe(true);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.otpAttempts).toBe(2);
  });

  it("locks for an hour after too many wrong codes in an hour", async () => {
    const user = await userWithCode();
    // Spread over several codes, never tripping the per-code lockout.
    for (let i = 0; i < OTP_HOURLY_FAILURES; i++) {
      await prisma.user.update({
        where: { id: user.id },
        data: { otpCode: "123456", otpExpiresAt: new Date(Date.now() + 300_000), otpAttempts: 0 },
      });
      await checkOtp(user.phone!, String(400000 + i));
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { otpCode: "123456", otpExpiresAt: new Date(Date.now() + 300_000), otpAttempts: 0, otpLockedUntil: null },
    });
    const result = await checkOtp(user.phone!, "999999");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("LOCKED");
      expect(result.minutesLeft).toBeGreaterThan(50);
    }
  });

  it("accepts the right code and forgives earlier wrong guesses", async () => {
    const user = await userWithCode();
    await checkOtp(user.phone!, "111111");
    const ok = await checkOtp(user.phone!, "123456");
    expect(ok.ok).toBe(true);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.otpAttempts).toBe(0);
  });

  it("removes the code when the text fails to send", async () => {
    const user = await makeClient();
    smsWorks = false;
    const issued = await issueOtp(user);
    expect(issued.ok).toBe(false);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.otpCode).toBeNull();
  });
});

describe("rate limiter", () => {
  it("lets exactly the limit through a simultaneous burst", async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => rateLimit("burst:test", 5, 60_000)),
    );
    expect(results.filter((r) => r.allowed).length).toBe(5);
  });
});

// ---------------------------------------------------------------------------

describe("booking without an account", () => {
  it("refuses to book onto an existing account by its phone number", async () => {
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const victim = await makeClient({ phone: "+250788555111" });

    const res = await createBooking(bookingReq(payload(car.id)));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.signInRequired).toBe(true);
    expect(body.error).not.toMatch(/code/i);
    expect(await prisma.booking.count({ where: { clientId: victim.id } })).toBe(0);
  });

  it("asks a new guest to create an account, and creates nothing itself", async () => {
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);

    const res = await createBooking(bookingReq(payload(car.id)));
    expect(res.status).toBe(401);
    expect((await res.json()).accountRequired).toBe(true);
    expect(await prisma.booking.count()).toBe(0);
    expect(await prisma.user.count({ where: { phone: "+250788555111" } })).toBe(0);
  });

  it("asks for the number to be confirmed first once codes can be sent", async () => {
    process.env.AT_API_KEY = "key";
    process.env.AT_USERNAME = "user";
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const client = await makeClient({ phoneVerifiedAt: null });
    currentUser = { id: client.id };

    const res = await createBooking(bookingReq(payload(car.id)));
    expect(res.status).toBe(403);
    expect((await res.json()).phoneVerificationRequired).toBe(true);
    expect(await prisma.booking.count()).toBe(0);

    await prisma.user.update({ where: { id: client.id }, data: { phoneVerifiedAt: new Date() } });
    expect((await createBooking(bookingReq(payload(car.id)))).status).toBe(200);
  });
});

describe("request flooding", () => {
  it("caps the requests one account can have waiting", async () => {
    const { profile } = await makeOwner();
    const client = await makeClient();
    currentUser = { id: client.id };

    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      const car = await makeCar(profile.id);
      statuses.push((await createBooking(bookingReq(payload(car.id)))).status);
    }
    expect(statuses).toEqual([200, 200, 200, 409]);
  });

  it("limits how many requests one address can send in an hour", async () => {
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await createBooking(
        bookingReq(payload(car.id, { clientPhone: `07885550${String(10 + i)}` }, 7 + i * 3), "198.51.100.7"),
      );
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10).every((s) => s !== 429)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it("refuses a request from a suspended account", async () => {
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const client = await makeClient({ isSuspended: true });
    currentUser = { id: client.id };
    expect((await createBooking(bookingReq(payload(car.id)))).status).toBe(403);
  });
});

describe("delivery fee", () => {
  it("charges the pickup point's fee whatever the browser sends", async () => {
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const point = await prisma.ownerLocation.create({
      data: { carId: car.id, name: "Airport", deliveryFee: 15_000, isApproved: true },
    });
    const client = await makeClient();
    currentUser = { id: client.id };

    const res = await createBooking(
      bookingReq(payload(car.id, { pickupLocationId: `owner_${point.id}`, deliveryFee: 0 })),
    );
    expect(res.status).toBe(200);
    const booking = await prisma.booking.findFirstOrThrow({ where: { clientId: client.id } });
    expect(booking.deliveryFee).toBe(15_000);
  });

  it("refuses another car's pickup point", async () => {
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const other = await makeCar(profile.id);
    const point = await prisma.ownerLocation.create({
      data: { carId: other.id, name: "Elsewhere", isApproved: true },
    });
    const client = await makeClient();
    currentUser = { id: client.id };

    const res = await createBooking(
      bookingReq(payload(car.id, { pickupLocationId: `owner_${point.id}` })),
    );
    expect(res.status).toBe(400);
  });
});

describe("unanswered requests", () => {
  async function waitingRequest(hoursAgo: number) {
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);
    const client = await makeClient();
    currentUser = { id: client.id };
    const res = await createBooking(bookingReq(payload(car.id)));
    const { bookingId } = await res.json();
    await prisma.booking.update({
      where: { id: bookingId },
      data: { createdAt: new Date(Date.now() - hoursAgo * 3600_000) },
    });
    return bookingId as string;
  }

  function cron() {
    return expireRequests(
      new Request("http://test/api/cron/auto-confirm", {
        headers: { authorization: "Bearer test-cron-secret" },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      }) as any,
    );
  }

  it("expires a request the owner has not answered in 5 hours", async () => {
    const id = await waitingRequest(6);
    await cron();
    const b = await prisma.booking.findUniqueOrThrow({ where: { id } });
    expect(b.status).toBe("CANCELLED");
    expect(b.autoConfirmedAt).toBeNull();
  });

  it("leaves a request the owner still has time to answer", async () => {
    const id = await waitingRequest(4);
    await cron();
    const b = await prisma.booking.findUniqueOrThrow({ where: { id } });
    expect(b.status).toBe("AWAITING_OWNER_CONFIRMATION");
  });

  it("follows the window set in the admin settings", async () => {
    await prisma.platformSetting.updateMany({ data: { ownerConfirmWindowHours: 3 } });
    const id = await waitingRequest(4);
    await cron();
    expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).status).toBe("CANCELLED");
  });
});

// ---------------------------------------------------------------------------

describe("sessions", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const jwt = (token: Record<string, unknown>) => authOptions.callbacks!.jwt!({ token } as any);

  it("ends the session of a suspended account on its next request", async () => {
    const user = await makeClient({ isSuspended: true });
    await expect(
      jwt({ id: user.id, role: "CLIENT", iat: Math.floor(Date.now() / 1000) }),
    ).rejects.toThrow("ACCOUNT_SUSPENDED");
  });

  it("takes admin access away from a demoted sub-admin straight away", async () => {
    const boss = await makeAdmin("SUPER_ADMIN");
    const admin = await makeAdmin("SUB_ADMIN");
    await prisma.subAdminProfile.create({
      data: { userId: admin.id, roleModules: ["FINANCE_MANAGER"], createdById: boss.id },
    });
    const issued = Math.floor(Date.now() / 1000);

    // Demoted the way the admin route does it.
    await prisma.subAdminProfile.delete({ where: { userId: admin.id } });
    await prisma.user.update({ where: { id: admin.id }, data: { role: "CLIENT" } });

    const token = await jwt({
      id: admin.id,
      role: "SUB_ADMIN",
      roleModules: ["FINANCE_MANAGER"],
      iat: issued,
    });
    expect(token.role).toBe("CLIENT");
    expect(token.roleModules).toEqual([]);
  });
});
