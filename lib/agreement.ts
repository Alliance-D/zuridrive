// =============================================================================
// ZuriDrive — rental agreements (server side)
//
// An owner can ask renters to accept a rental agreement before sending a
// request: ZuriDrive's standard agreement filled in from the booking
// (lib/agreement-template.ts), plus terms of their own as text or a PDF.
//
//   • Nothing happens unless a Super Admin has switched agreements on
//     (PlatformSetting.agreementsEnabled), which waits for a lawyer's review.
//   • The renter ticks to accept it in the booking wizard; POST /api/bookings
//     refuses the request without that tick.
//   • What they accepted is kept with the booking (BookingAgreement): the
//     facts, the owner's terms at that moment, the template version and the
//     language. Later changes never alter it.
//   • The listing and ZuriDrive's Terms of Service win on any conflict.
// =============================================================================

import { createTranslator } from "next-intl";
import type { BookingAgreement, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getPlatformSettings } from "@/lib/platform-settings";
import { formatMoney } from "@/lib/currency";
import en from "@/messages/en.json";
import rw from "@/messages/rw.json";
import {
  AGREEMENT_VERSION,
  agreementDate,
  agreementSections,
  type AgreementFacts,
  type AgreementSection,
  type OwnerTerms,
} from "@/lib/agreement-template";

export { AGREEMENT_VERSION, type AgreementFacts, type OwnerTerms };

/** The owner's agreement, if renters must accept one for their cars right now. */
export async function activeOwnerTerms(ownerProfileId: string): Promise<OwnerTerms | null> {
  if (!(await getPlatformSettings()).agreementsEnabled) return null;
  const owner = await prisma.carOwnerProfile.findUnique({
    where: { id: ownerProfileId },
    select: { agreementEnabled: true, agreementClauses: true, agreementPdfUrl: true, agreementPdfName: true },
  });
  if (!owner?.agreementEnabled) return null;
  return {
    clauses: owner.agreementClauses,
    pdfUrl: owner.agreementPdfUrl,
    pdfName: owner.agreementPdfUrl ? owner.agreementPdfName ?? "terms.pdf" : null,
  };
}

/** Where the renter picks the car up, in words, from the booking's location choice. */
export async function pickupPlace(opts: {
  platformLocationId: string | null;
  ownerLocationId: string | null;
  customText?: string | null;
}): Promise<string> {
  if (opts.ownerLocationId) {
    const l = await prisma.ownerLocation.findUnique({
      where: { id: opts.ownerLocationId },
      select: { name: true, neighborhood: { select: { name: true } } },
    });
    if (l) return l.neighborhood ? `${l.name}, ${l.neighborhood.name}` : l.name;
  }
  if (opts.platformLocationId) {
    const l = await prisma.platformLocation.findUnique({ where: { id: opts.platformLocationId }, select: { name: true } });
    if (l) return l.name;
  }
  return opts.customText?.trim() || "—";
}

/** Keeps the agreement the renter accepted with their booking. */
export function saveBookingAgreement(
  tx: Prisma.TransactionClient,
  data: { bookingId: string; renterId: string; locale: string; facts: AgreementFacts; terms: OwnerTerms },
) {
  return tx.bookingAgreement.create({
    data: {
      bookingId: data.bookingId,
      acceptedById: data.renterId,
      templateVersion: AGREEMENT_VERSION,
      locale: data.locale === "rw" ? "rw" : "en",
      facts: data.facts as unknown as Prisma.InputJsonValue,
      ownerClauses: data.terms.clauses?.trim() || null,
      ownerPdfUrl: data.terms.pdfUrl,
      ownerPdfName: data.terms.pdfName,
    },
  });
}

const MESSAGES = {
  en,
  // Untranslated keys fall back to English, as they do on the site.
  rw: { ...en, ...rw, agreement: { ...en.agreement, ...rw.agreement }, enum: { ...en.enum, ...rw.enum } },
} as const;

/** The translators and formatters the template needs, in one language. */
export function agreementRenderer(locale: string, version: string = AGREEMENT_VERSION) {
  const lang = locale === "rw" ? "rw" : "en";
  const messages = MESSAGES[lang] as unknown as Record<string, unknown>;
  const t = createTranslator({ locale: lang, messages, namespace: `agreement.${version}` as never }) as unknown as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  const tEnum = createTranslator({ locale: lang, messages, namespace: "enum" as never }) as unknown as (key: string) => string;
  return { t, tEnum, money: formatMoney, date: agreementDate(lang === "rw" ? "rw" : "en-GB") };
}

/** A kept agreement as text, in the language and version the renter accepted it in. */
export function renderBookingAgreement(
  a: Pick<BookingAgreement, "templateVersion" | "locale" | "facts" | "ownerClauses" | "ownerPdfUrl" | "ownerPdfName" | "acceptedAt">,
  opts: { showPlate: boolean; confirmedAt: Date | null },
): { title: string; sections: AgreementSection[]; intro: string } {
  const r = agreementRenderer(a.locale, a.templateVersion);
  const facts = a.facts as unknown as AgreementFacts;
  return {
    title: r.t("title"),
    intro: r.t("intro", { reference: facts.reference }),
    sections: agreementSections(
      facts,
      { clauses: a.ownerClauses, pdfUrl: a.ownerPdfUrl, pdfName: a.ownerPdfName },
      {
        ...r,
        showPlate: opts.showPlate,
        acceptedAt: a.acceptedAt.toISOString(),
        confirmedAt: opts.confirmedAt?.toISOString() ?? null,
      },
    ),
  };
}

/** What the facts are built from: the car as loaded with its owner, and the priced trip. */
export interface FactsInput {
  reference: string;
  renterName: string;
  car: {
    make: string;
    model: string;
    year: number;
    color: string;
    seatingCapacity: number;
    transmission: string;
    fuelType: string;
    licensePlate: string;
    fuelPolicy: { type: AgreementFacts["fuel"]["type"]; refuelingFee: number | null } | null;
    owner: { businessName: string | null; registrationNumber: string | null; ownerType: string; user: { name: string | null } };
  };
  currency: string;
  start: Date;
  end: Date;
  place: string;
  withDriver: boolean;
  scope: "IN_CITY" | "OUTSIDE_CITY" | null;
  /** From calculateBookingPrice. */
  pricing: {
    durationDays: number;
    baseAmount: number;
    driverSurchargeTotal: number;
    deliveryFee: number;
    subtotalBeforeDeposit: number;
    commissionAmount: number;
    depositAmount: number;
  };
  feeOnline: boolean;
}

export function agreementFacts(i: FactsInput): AgreementFacts {
  const company = i.car.owner.ownerType === "COMPANY" && i.car.owner.businessName ? i.car.owner.businessName : null;
  return {
    reference: i.reference,
    owner: {
      name: i.car.owner.user.name ?? "—",
      business: company,
      registration: company ? i.car.owner.registrationNumber : null,
    },
    renter: { name: i.renterName },
    car: {
      make: i.car.make,
      model: i.car.model,
      year: i.car.year,
      color: i.car.color,
      seats: i.car.seatingCapacity,
      transmission: i.car.transmission,
      fuelType: i.car.fuelType,
      plate: i.car.licensePlate,
    },
    trip: {
      start: i.start.toISOString(),
      end: i.end.toISOString(),
      days: i.pricing.durationDays,
      place: i.place,
      withDriver: i.withDriver,
      scope: i.scope,
    },
    money: {
      currency: i.currency,
      rental: i.pricing.baseAmount,
      driver: i.pricing.driverSurchargeTotal,
      delivery: i.pricing.deliveryFee,
      total: i.pricing.subtotalBeforeDeposit,
      bookingFee: i.pricing.commissionAmount,
      feeOnline: i.feeOnline,
      // The same sum as rentalDueAtPickup in lib/booking/fee.ts.
      atPickup: i.pricing.subtotalBeforeDeposit - i.pricing.commissionAmount,
      deposit: i.pricing.depositAmount,
    },
    fuel: { type: i.car.fuelPolicy?.type ?? null, refuelFee: i.car.fuelPolicy?.refuelingFee ?? null },
  };
}
