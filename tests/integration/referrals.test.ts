/**
 * Referrals: credit for a friend who joins, credit or free plan months for the
 * person who invited them once the friend finishes a first trip, and the
 * guards that stop someone inviting themselves.
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeClient, makeOwner, makeCar, makeSettings, makePlans, makeAdmin, feeBooking, phone } from "../helpers/factories";
import { ensureReferralCode, settleReferrals, recordReferral, BLOCK_OWN_CAR, BLOCK_SAME_NUMBER } from "@/lib/referrals";
import { checkPromoCode } from "@/lib/promo";

let currentUser: { id: string; role?: string } | null = null;

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(async () => (currentUser ? { user: currentUser } : null)),
}));

vi.mock("@/lib/sms", () => ({
  sendSms: vi.fn(async () => ({ success: true })),
  sendOtpSms: vi.fn(async () => ({ success: true })),
  generateOtp: () => "123456",
  SMS_TEMPLATES: new Proxy({}, { get: () => () => "sms" }),
}));

const { POST: signup } = await import("@/app/api/auth/signup/route");
const { POST: ownerSignup } = await import("@/app/api/auth/signup/owner/route");
const { PATCH: patchReferral } = await import("@/app/api/admin/referrals/[id]/route");
const { PATCH: patchSettings } = await import("@/app/api/admin/referrals/settings/route");

function req(url: string, body: unknown, method = "POST") {
  return new Request(`http://test${url}`, {
    method,
    headers: { "Content-Type": "application/json", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` },
    body: JSON.stringify(body),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
}

const ON = {
  referralsEnabled: true,
  referralWelcomeAmount: 2_000,
  referralRewardAmount: 3_000,
  referralOwnerFreeMonths: 1,
  referralQualifyDays: 90,
  referralMaxPerMonth: 10,
  referralCreditExpiryDays: 90,
};

async function joinAsRenter(code: string) {
  const res = await signup(
    req("/api/auth/signup", {
      phone: phone(),
      name: "Aline Uwase",
      password: "Gorilla-Trek-2026",
      acceptTerms: true,
      referralCode: code.toLowerCase(),
    }),
  );
  expect(res.status).toBe(201);
  return (await res.json()).user.id as string;
}

/** A finished trip for `clientId` with a car from a fresh owner. */
async function finishedTrip(clientId: string, carOwnerProfileId?: string) {
  const ownerProfileId = carOwnerProfileId ?? (await makeOwner()).profile.id;
  const car = await makeCar(ownerProfileId);
  const booking = await feeBooking(car.id, clientId, { status: "COMPLETED" });
  await prisma.booking.update({ where: { id: booking.id }, data: { tripEndedAt: new Date() } });
  return booking;
}

beforeEach(async () => {
  await resetDatabase();
  await makeSettings(ON);
  currentUser = null;
});

afterAll(disconnect);

describe("joining with a friend's code", () => {
  it("gives a renter welcome credit and records who invited them", async () => {
    const friend = await makeClient({ name: "Eric Mugisha" });
    const code = await ensureReferralCode(friend.id);
    const newId = await joinAsRenter(code);

    const referral = await prisma.referral.findUniqueOrThrow({ where: { refereeId: newId }, include: { welcomeCredit: true } });
    expect(referral.referrerId).toBe(friend.id);
    expect(referral.status).toBe("PENDING");
    expect(referral.welcomeCredit?.amount).toBe(2_000);
    expect(referral.welcomeCredit?.reason).toBe("REFERRAL_WELCOME");
    const note = await prisma.notification.findFirstOrThrow({ where: { userId: newId } });
    expect(note.titleKey).toBe("referralWelcomeTitle");
  });

  it("does nothing while referrals are off, or with an unknown code, and signup still works", async () => {
    const friend = await makeClient();
    const code = await ensureReferralCode(friend.id);
    await makeSettings({ referralsEnabled: false });
    await joinAsRenter(code);
    await makeSettings({ referralsEnabled: true });
    await joinAsRenter("NOSUCH");
    expect(await prisma.referral.count()).toBe(0);
    expect(await prisma.renterCredit.count()).toBe(0);
  });

  it("is not counted when the friend's number is the inviter's MoMo number", async () => {
    const { user: inviter, profile } = await makeOwner();
    const code = await ensureReferralCode(inviter.id);
    const second = phone();
    await prisma.carOwnerProfile.update({ where: { id: profile.id }, data: { momoNumber: second.replace("+250", "0") } });

    const res = await signup(
      req("/api/auth/signup", { phone: second, name: "Same Person", password: "Gorilla-Trek-2026", acceptTerms: true, referralCode: code }),
    );
    const id = (await res.json()).user.id;
    const referral = await prisma.referral.findUniqueOrThrow({ where: { refereeId: id } });
    expect(referral.status).toBe("BLOCKED");
    expect(referral.blockedReason).toBe(BLOCK_SAME_NUMBER);
    expect(referral.welcomeCreditId).toBeNull();
  });

  it("lets someone be invited only once", async () => {
    const a = await makeClient();
    const b = await makeClient();
    const newcomer = await makeClient();
    expect(await recordReferral({ code: await ensureReferralCode(a.id), refereeId: newcomer.id, kind: "RENTER" })).not.toBeNull();
    expect(await recordReferral({ code: await ensureReferralCode(b.id), refereeId: newcomer.id, kind: "RENTER" })).toBeNull();
    // Nor by their own code.
    expect(await recordReferral({ code: await ensureReferralCode(newcomer.id), refereeId: newcomer.id, kind: "RENTER" })).toBeNull();
  });
});

describe("paying out", () => {
  it("gives the inviter credit after the friend's first finished trip, once", async () => {
    const inviter = await makeClient();
    const friendId = await joinAsRenter(await ensureReferralCode(inviter.id));

    expect((await settleReferrals()).rewarded).toBe(0); // No trip yet.
    const trip = await finishedTrip(friendId);
    expect((await settleReferrals()).rewarded).toBe(1);
    expect((await settleReferrals()).rewarded).toBe(0);

    const referral = await prisma.referral.findUniqueOrThrow({ where: { refereeId: friendId }, include: { rewardCredit: true } });
    expect(referral.status).toBe("REWARDED");
    expect(referral.qualifyingBookingId).toBe(trip.id);
    expect(referral.rewardCredit).toMatchObject({ userId: inviter.id, amount: 3_000, reason: "REFERRAL_REWARD" });
    expect(await prisma.notification.count({ where: { userId: inviter.id, titleKey: "referralRewardTitle" } })).toBe(1);
  });

  it("doesn't count a trip that isn't finished", async () => {
    const inviter = await makeClient();
    const friendId = await joinAsRenter(await ensureReferralCode(inviter.id));
    const car = await makeCar((await makeOwner()).profile.id);
    await feeBooking(car.id, friendId, { status: "CONFIRMED" });
    expect((await settleReferrals()).rewarded).toBe(0);
  });

  it("stops a referral whose first trip was with the inviter's own car", async () => {
    const { user: inviter, profile } = await makeOwner();
    const friendId = await joinAsRenter(await ensureReferralCode(inviter.id));
    await finishedTrip(friendId, profile.id);

    expect((await settleReferrals()).blocked).toBe(1);
    const referral = await prisma.referral.findUniqueOrThrow({ where: { refereeId: friendId } });
    expect(referral).toMatchObject({ status: "BLOCKED", blockedReason: BLOCK_OWN_CAR, rewardCreditId: null });
  });

  it("expires a referral with no finished trip in time", async () => {
    const inviter = await makeClient();
    const friendId = await joinAsRenter(await ensureReferralCode(inviter.id));
    const later = new Date(Date.now() + 91 * 864e5);
    expect((await settleReferrals(later)).expired).toBe(1);
    await finishedTrip(friendId);
    expect((await settleReferrals(later)).rewarded).toBe(0);
  });

  it("holds rewards past the monthly number per person until next month", async () => {
    await makeSettings({ referralMaxPerMonth: 1 });
    const inviter = await makeClient();
    const code = await ensureReferralCode(inviter.id);
    for (let i = 0; i < 2; i++) await finishedTrip(await joinAsRenter(code));

    const first = await settleReferrals();
    expect(first).toMatchObject({ rewarded: 1, waiting: 1 });
    const nextMonth = new Date(Date.now() + 35 * 864e5);
    expect((await settleReferrals(nextMonth)).rewarded).toBe(1);
  });
});

describe("the monthly limit shared with promo codes", () => {
  it("holds back welcome credit that would pass it, and gives it once there's room", async () => {
    await makeSettings({ promoMonthlyCap: 1_000 });
    const inviter = await makeClient();
    const friendId = await joinAsRenter(await ensureReferralCode(inviter.id));
    expect((await prisma.referral.findUniqueOrThrow({ where: { refereeId: friendId } })).welcomeCreditId).toBeNull();

    await makeSettings({ promoMonthlyCap: 10_000 });
    expect((await settleReferrals()).welcomes).toBe(1);
    expect((await prisma.referral.findUniqueOrThrow({ where: { refereeId: friendId } })).welcomeCreditId).not.toBeNull();
  });

  it("counts referral credit against promo codes", async () => {
    await makeSettings({ promoMonthlyCap: 3_000 });
    const admin = await makeAdmin();
    await prisma.promoCode.create({
      data: { code: "TENK", discountType: "FIXED", discountValue: 2_000, startsAt: new Date(Date.now() - 864e5), createdById: admin.id },
    });
    const check = () => checkPromoCode({ code: "TENK", userId: null, fee: 10_000, currency: "RWF" });
    expect((await check()).ok).toBe(true);

    await joinAsRenter(await ensureReferralCode((await makeClient()).id)); // 2,000 welcome credit
    expect(await check()).toEqual({ ok: false, reason: "budget" });
  });
});

describe("owner invites owner", () => {
  async function joinAsOwner(code: string) {
    const p = phone();
    const res = await ownerSignup(
      req("/api/auth/signup/owner", { phone: p, name: "Jean Bosco", password: "Gorilla-Trek-2026", acceptTerms: true, referralCode: code }),
    );
    expect(res.status).toBeLessThan(300);
    const user = await prisma.user.findUniqueOrThrow({ where: { phone: p }, include: { carOwnerProfile: true } });
    return { userId: user.id, profileId: user.carOwnerProfile!.id };
  }

  it("adds a free month to the inviter's plan after the new owner's first finished booking", async () => {
    const { basic } = await makePlans();
    const { user: inviter, profile } = await makeOwner();
    const ends = new Date(Date.now() + 10 * 864e5);
    const sub = await prisma.ownerSubscription.create({
      data: { ownerId: profile.id, planId: basic.id, status: "ACTIVE", expiresAt: ends },
    });

    const joined = await joinAsOwner(await ensureReferralCode(inviter.id));
    const referral = await prisma.referral.findUniqueOrThrow({ where: { refereeId: joined.userId } });
    expect(referral).toMatchObject({ kind: "OWNER", welcomeCreditId: null });

    await finishedTrip((await makeClient()).id, joined.profileId);
    expect((await settleReferrals()).rewarded).toBe(1);

    const after = await prisma.ownerSubscription.findUniqueOrThrow({ where: { id: sub.id } });
    expect(after.expiresAt.getTime()).toBe(ends.getTime() + 30 * 864e5);
    expect(await prisma.referral.findUniqueOrThrow({ where: { id: referral.id } })).toMatchObject({
      status: "REWARDED",
      rewardMonths: 1,
      rewardSubscriptionId: sub.id,
    });
  });

  it("starts a free trial of the cheapest plan when the inviter has none", async () => {
    const { basic } = await makePlans();
    const { user: inviter, profile } = await makeOwner();
    const joined = await joinAsOwner(await ensureReferralCode(inviter.id));
    await finishedTrip((await makeClient()).id, joined.profileId);
    await settleReferrals();

    const trial = await prisma.ownerSubscription.findFirstOrThrow({ where: { ownerId: profile.id } });
    expect(trial).toMatchObject({ planId: basic.id, status: "TRIAL", pricePaid: null });
  });

  it("doesn't count a booking the inviter made on the new owner's car", async () => {
    await makePlans();
    const { user: inviter } = await makeOwner();
    const joined = await joinAsOwner(await ensureReferralCode(inviter.id));
    await finishedTrip(inviter.id, joined.profileId);
    expect((await settleReferrals()).blocked).toBe(1);
  });
});

describe("admin", () => {
  it("can stop a waiting referral, with a reason, and allow it again", async () => {
    const admin = await makeAdmin();
    currentUser = { id: admin.id, role: "SUPER_ADMIN" };
    const friendId = await joinAsRenter(await ensureReferralCode((await makeClient()).id));
    const { id } = await prisma.referral.findUniqueOrThrow({ where: { refereeId: friendId } });

    const call = (body: unknown) => patchReferral(req(`/api/admin/referrals/${id}`, body, "PATCH"), { params: { id } });
    expect((await call({ action: "block", reason: "" })).status).toBe(400);
    expect((await call({ action: "block", reason: "Same household" })).status).toBe(200);
    await finishedTrip(friendId);
    expect((await settleReferrals()).rewarded).toBe(0);

    expect((await call({ action: "unblock" })).status).toBe(200);
    expect((await settleReferrals()).rewarded).toBe(1);
    expect(await prisma.adminAction.count({ where: { actionType: "REFERRAL_UPDATED" } })).toBe(2);
  });

  it("only lets a Super Admin change the settings, within limits", async () => {
    const sub = await makeAdmin("SUB_ADMIN");
    currentUser = { id: sub.id, role: "SUB_ADMIN" };
    expect((await patchSettings(req("/api/admin/referrals/settings", ON, "PATCH"))).status).toBe(403);

    const admin = await makeAdmin();
    currentUser = { id: admin.id, role: "SUPER_ADMIN" };
    expect((await patchSettings(req("/api/admin/referrals/settings", { ...ON, referralQualifyDays: 1 }, "PATCH"))).status).toBe(400);
    expect((await patchSettings(req("/api/admin/referrals/settings", { ...ON, referralRewardAmount: 5_000 }, "PATCH"))).status).toBe(200);
    expect((await prisma.platformSetting.findUniqueOrThrow({ where: { id: "singleton" } })).referralRewardAmount).toBe(5_000);
    const log = await prisma.adminAction.findFirstOrThrow({ where: { actionType: "REFERRAL_UPDATED" } });
    expect(log.metadata).toMatchObject({ changed: ["referralRewardAmount"] });
  });
});
