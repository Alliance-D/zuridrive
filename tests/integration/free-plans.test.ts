/**
 * Plans the admin has priced at 0.
 *
 * On live every plan was 0 RWF and none could be activated: the only path went
 * through MoMo, which asked the owner to "Pay RWF 0" and then failed. Owners
 * were stuck on the free tier's single car. A 0 plan now starts at once; a
 * priced plan still cannot be had for nothing.
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeOwner, makePlans, makeSettings } from "../helpers/factories";
import { getOwnerAllowance } from "@/lib/subscriptions/limits";

let currentUser: { id: string; role?: string } | null = null;

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(async () =>
    currentUser ? { user: currentUser } : null,
  ),
}));

const { POST: ownerSubscription } = await import(
  "@/app/api/owner/subscription/route"
);

function req(body: unknown) {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
}

beforeEach(async () => {
  await resetDatabase();
  await makeSettings();
  currentUser = null;
});

afterAll(disconnect);

describe("a plan priced at 0", () => {
  it("activates straight away, with no payment", async () => {
    const plans = await makePlans();
    await prisma.subscriptionPlan.update({
      where: { id: plans.basic.id },
      data: { priceMonthly: 0 },
    });
    const owner = await makeOwner();
    currentUser = { id: owner.user.id, role: "OWNER" };

    const res = await ownerSubscription(
      req({ action: "activate_free", planId: plans.basic.id }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("CONFIRMED");

    const allowance = await getOwnerAllowance(owner.profile.id);
    expect(allowance.status).toBe("ACTIVE");
    expect(allowance.plan?.id).toBe(plans.basic.id);
  });

  it("cannot be used to take a priced plan for free", async () => {
    const plans = await makePlans();
    const owner = await makeOwner();
    currentUser = { id: owner.user.id, role: "OWNER" };

    const res = await ownerSubscription(
      req({ action: "activate_free", planId: plans.premium.id }),
    );
    expect(res.status).toBe(409);
    expect(
      await prisma.ownerSubscription.count({ where: { ownerId: owner.profile.id } }),
    ).toBe(0);
  });

  it("needs a signed-in owner", async () => {
    const plans = await makePlans();
    const res = await ownerSubscription(
      req({ action: "activate_free", planId: plans.basic.id }),
    );
    expect(res.status).toBe(401);
  });
});

describe("what the owner is told about their plan", () => {
  it("does not call a plan never paid for 'lapsed'", async () => {
    const plans = await makePlans();
    const owner = await makeOwner();
    // A MoMo attempt that never went through.
    await prisma.ownerSubscription.create({
      data: {
        ownerId: owner.profile.id,
        planId: plans.basic.id,
        status: "PENDING_PAYMENT",
        expiresAt: new Date(Date.now() + 30 * 864e5),
      },
    });

    const allowance = await getOwnerAllowance(owner.profile.id);
    expect(allowance.status).toBe("NONE");
  });

  it("counts a TRIAL even when an older cancelled plan exists", async () => {
    const plans = await makePlans();
    const owner = await makeOwner();
    await prisma.ownerSubscription.create({
      data: {
        ownerId: owner.profile.id,
        planId: plans.basic.id,
        status: "CANCELLED",
        expiresAt: new Date(Date.now() - 864e5),
      },
    });
    await prisma.ownerSubscription.create({
      data: {
        ownerId: owner.profile.id,
        planId: plans.pro.id,
        status: "TRIAL",
        expiresAt: new Date(Date.now() + 30 * 864e5),
      },
    });

    const allowance = await getOwnerAllowance(owner.profile.id);
    expect(allowance.status).toBe("TRIAL");
    expect(allowance.plan?.id).toBe(plans.pro.id);
  });
});
