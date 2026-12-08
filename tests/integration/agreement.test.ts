/**
 * Rental agreements: only when switched on (platform and owner), the renter
 * must accept before the request goes through, and what they accepted is
 * kept with the booking, unchanged by anything the owner does later.
 */

import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import { prisma, resetDatabase, disconnect } from "../helpers/db";
import { makeClient, makeOwner, makeCar, makeSettings } from "../helpers/factories";

let currentUser: { id: string; role?: string } | null = null;

vi.mock("next-auth", () => ({
  getServerSession: vi.fn(async () => (currentUser ? { user: currentUser } : null)),
}));

vi.mock("@/lib/sms", () => ({
  sendSms: vi.fn(async () => ({ success: true })),
  SMS_TEMPLATES: new Proxy({}, { get: () => () => "sms" }),
}));

const { POST: createBooking } = await import("@/app/api/bookings/route");
const { PATCH: saveOwnerAgreement } = await import("@/app/api/owner/agreement/route");
const { renderBookingAgreement } = await import("@/lib/agreement");

function req(url: string, body: unknown, method = "POST", headers: Record<string, string> = {}) {
  return new Request(`http://test${url}`, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
}

function booking(carId: string, extra: Record<string, unknown> = {}) {
  return {
    carId,
    tripScope: "IN_CITY",
    startDate: new Date(Date.now() + 7 * 864e5).toISOString(),
    endDate: new Date(Date.now() + 10 * 864e5).toISOString(),
    withDriver: false,
    deliveryFee: 0,
    customLocationText: "Kigali Convention Centre",
    clientName: "Aline Uwase",
    clientPhone: "+250788000111",
    licenceAttested: true,
    acceptTerms: true,
    paymentMethod: "DIRECT",
    ...extra,
  };
}

async function ownerWithAgreement(clauses = "No smoking in the car.") {
  const { user, profile } = await makeOwner();
  await prisma.carOwnerProfile.update({
    where: { id: profile.id },
    data: { agreementEnabled: true, agreementClauses: clauses },
  });
  const car = await makeCar(profile.id, {}, { depositAmount: 100_000 });
  return { user, profile, car };
}

const all = (a: ReturnType<typeof renderBookingAgreement>) =>
  a.sections.flatMap((s) => [s.title, ...s.lines, s.clauses ?? ""]).join("\n");

beforeEach(async () => {
  await resetDatabase();
  await makeSettings();
  currentUser = null;
  process.env.CLOUDINARY_CLOUD_NAME = "zdtest";
});

afterAll(disconnect);

describe("asking renters to accept it", () => {
  it("does nothing while agreements are switched off for the platform", async () => {
    const { car } = await ownerWithAgreement();
    currentUser = { id: (await makeClient()).id };
    const res = await createBooking(req("/api/bookings", booking(car.id)));
    expect(res.status).toBe(200);
    expect(await prisma.bookingAgreement.count()).toBe(0);
  });

  it("refuses the request until the renter accepts, then keeps what they accepted", async () => {
    await makeSettings({ agreementsEnabled: true });
    const { car } = await ownerWithAgreement();
    currentUser = { id: (await makeClient()).id };

    const refused = await createBooking(req("/api/bookings", booking(car.id)));
    expect(refused.status).toBe(400);
    expect(await prisma.booking.count()).toBe(0);

    const res = await createBooking(req("/api/bookings", booking(car.id, { acceptAgreement: true })));
    expect(res.status).toBe(200);
    const { bookingId } = await res.json();

    const b = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { agreement: true } });
    const kept = b.agreement!;
    expect(kept).toMatchObject({ templateVersion: "v1", locale: "en", ownerClauses: "No smoking in the car.", acceptedById: b.clientId });
    const facts = kept.facts as Record<string, Record<string, unknown>>;
    expect(facts.renter.name).toBe("Aline Uwase");
    expect(facts.trip.place).toBe("Kigali Convention Centre");
    expect(facts.money).toMatchObject({
      total: b.subtotal,
      bookingFee: b.commissionAmount,
      atPickup: b.subtotal - b.commissionAmount,
      deposit: 100_000,
      feeOnline: false,
    });
  });

  it("doesn't ask for an owner who hasn't switched theirs on", async () => {
    await makeSettings({ agreementsEnabled: true });
    const { profile } = await makeOwner();
    const car = await makeCar(profile.id);
    currentUser = { id: (await makeClient()).id };
    expect((await createBooking(req("/api/bookings", booking(car.id)))).status).toBe(200);
    expect(await prisma.bookingAgreement.count()).toBe(0);
  });
});

describe("the kept copy", () => {
  it("doesn't change when the owner changes their terms, and shows the plate only once confirmed", async () => {
    await makeSettings({ agreementsEnabled: true });
    const { profile, car } = await ownerWithAgreement("No smoking in the car.");
    currentUser = { id: (await makeClient()).id };
    const { bookingId } = await (await createBooking(req("/api/bookings", booking(car.id, { acceptAgreement: true })))).json();

    await prisma.carOwnerProfile.update({ where: { id: profile.id }, data: { agreementClauses: "Pets allowed." } });
    const kept = await prisma.bookingAgreement.findUniqueOrThrow({ where: { bookingId } });

    const forRenter = all(renderBookingAgreement(kept, { showPlate: false, confirmedAt: null }));
    expect(forRenter).toContain("No smoking in the car.");
    expect(forRenter).not.toContain("Pets allowed.");
    expect(forRenter).not.toContain(car.licensePlate);
    expect(forRenter).toContain("Aline Uwase");

    const confirmed = all(renderBookingAgreement(kept, { showPlate: true, confirmedAt: new Date() }));
    expect(confirmed).toContain(`Plate number: ${car.licensePlate}`);
    expect(confirmed).toContain("Booking confirmed on");
  });

  it("reads in the language it was accepted in", async () => {
    await makeSettings({ agreementsEnabled: true });
    const { car } = await ownerWithAgreement();
    currentUser = { id: (await makeClient()).id };
    const { bookingId } = await (
      await createBooking(req("/api/bookings", booking(car.id, { acceptAgreement: true }), "POST", { "Accept-Language": "rw" }))
    ).json();
    const kept = await prisma.bookingAgreement.findUniqueOrThrow({ where: { bookingId } });
    const text = renderBookingAgreement({ ...kept, locale: "rw" }, { showPlate: false, confirmedAt: null });
    expect(text.title).toBe("Amasezerano yo gukodesha imodoka");
  });
});

describe("the owner's settings", () => {
  it("are closed while agreements are off, and accept only PDFs uploaded to ZuriDrive", async () => {
    const { user, profile } = await makeOwner();
    currentUser = { id: user.id, role: "OWNER" };
    const body = { enabled: true, clauses: "Return it clean.", pdfUrl: null, pdfName: null };
    expect((await saveOwnerAgreement(req("/api/owner/agreement", body, "PATCH"))).status).toBe(403);

    await makeSettings({ agreementsEnabled: true });
    const outside = { ...body, pdfUrl: "https://example.com/terms.pdf", pdfName: "terms.pdf" };
    expect((await saveOwnerAgreement(req("/api/owner/agreement", outside, "PATCH"))).status).toBe(400);
    expect((await saveOwnerAgreement(req("/api/owner/agreement", { ...body, clauses: "x".repeat(3001) }, "PATCH"))).status).toBe(400);

    const ours = { ...body, pdfUrl: "https://res.cloudinary.com/zdtest/raw/upload/v1/zuridrive/agreements/abc.pdf", pdfName: "My terms.pdf" };
    expect((await saveOwnerAgreement(req("/api/owner/agreement", ours, "PATCH"))).status).toBe(200);
    expect(await prisma.carOwnerProfile.findUniqueOrThrow({ where: { id: profile.id } })).toMatchObject({
      agreementEnabled: true,
      agreementClauses: "Return it clean.",
      agreementPdfName: "My terms.pdf",
    });
  });
});
