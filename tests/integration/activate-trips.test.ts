/**
 * A trip starts once both sides have photographed the car (spec §8.1).
 *
 * The pre-trip photos are what a deposit dispute is decided on, so the trip
 * waits for them and nags — in-app, which is free — whoever is missing. It
 * does not wait for ever: everything after handover, the owner's payout
 * included, hangs off ACTIVE, so past the grace period the trip starts anyway.
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeOwner, makeCar, makeClient, paidBooking, makeSettings } from "../helpers/factories";

process.env.CRON_SECRET = "test-cron-secret";

vi.mock("@/lib/sms", () => ({ sendSms: async () => ({ success: true }) }));

const { GET } = await import("@/app/api/cron/activate-trips/route");

function run() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return GET(
    new Request("http://test/api/cron/activate-trips", {
      headers: { authorization: "Bearer test-cron-secret" },
    }) as any,
  );
}

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

async function tripStarted(startDate: Date) {
  const owner = await makeOwner();
  const client = await makeClient();
  const car = await makeCar(owner.profile.id);
  const booking = await paidBooking(car.id, client.id, {
    status: "CONFIRMED",
    startDate,
    endDate: new Date(startDate.getTime() + 3 * 86_400_000),
  });
  return { booking, clientId: client.id, ownerUserId: owner.user.id };
}

async function photo(bookingId: string, uploadedById: string) {
  await prisma.bookingConditionPhoto.create({
    data: { bookingId, uploadedById, isPreTrip: true, url: "https://x/p.jpg", publicId: "p" },
  });
}

const status = async (id: string) =>
  (await prisma.booking.findUniqueOrThrow({ where: { id } })).status;

beforeEach(async () => {
  await resetDatabase();
  await makeSettings();
});

afterAll(disconnect);

describe("activating trips", () => {
  it("starts a trip once both parties have uploaded pre-trip photos", async () => {
    const { booking, clientId, ownerUserId } = await tripStarted(hoursAgo(1));
    await photo(booking.id, clientId);
    await photo(booking.id, ownerUserId);

    await run();
    expect(await status(booking.id)).toBe("ACTIVE");
  });

  it("waits while either side is missing, and reminds only that side", async () => {
    const { booking, clientId, ownerUserId } = await tripStarted(hoursAgo(1));
    await photo(booking.id, clientId);

    const body = await (await run()).json();
    expect(body.waitingForPhotos).toBe(1);
    expect(await status(booking.id)).toBe("CONFIRMED");

    const reminders = await prisma.notification.findMany({
      where: { type: "PRE_TRIP_PHOTO_REMINDER" },
    });
    expect(reminders.map((r) => r.userId)).toEqual([ownerUserId]);
  });

  it("reminds once, not every hour", async () => {
    await tripStarted(hoursAgo(1));

    await run();
    await run();

    // Client and owner, one each.
    expect(await prisma.notification.count({ where: { type: "PRE_TRIP_PHOTO_REMINDER" } })).toBe(2);
  });

  it("keeps waiting through the pickup day, not just until 06:00", async () => {
    // startDate is midnight; 10:00 on the pickup day is a normal handover time.
    const { booking } = await tripStarted(hoursAgo(10));

    await run();
    expect(await status(booking.id)).toBe("CONFIRMED");
  });

  it("starts the trip anyway once the pickup day is over, so nothing is stranded", async () => {
    const { booking } = await tripStarted(hoursAgo(25));

    await run();
    expect(await status(booking.id)).toBe("ACTIVE");
  });

  it("ignores photos that have been deleted", async () => {
    const { booking, clientId, ownerUserId } = await tripStarted(hoursAgo(1));
    await photo(booking.id, clientId);
    await prisma.bookingConditionPhoto.create({
      data: {
        bookingId: booking.id,
        uploadedById: ownerUserId,
        isPreTrip: true,
        url: "https://x/p.jpg",
        publicId: "p",
        isDeleted: true,
      },
    });

    await run();
    expect(await status(booking.id)).toBe("CONFIRMED");
  });
});
