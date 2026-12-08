// =============================================================================
// ZuriDrive — the rental agreement's text
//
// ZuriDrive's standard agreement (messages agreement.v1), filled in from one
// booking's facts, plus the owner's own terms. The same function renders the
// preview a renter reads before sending a request, the copy kept with the
// booking, and the owner's "see what renters see" page, so all three always
// say the same thing. No server imports: the booking wizard uses it too.
//
// The template text comes from the Terms of Service and says nothing they
// don't. A new wording gets a new version (agreement.v2) and the old one stays,
// because each booking is rendered with the version its renter accepted.
// The template must be reviewed by a lawyer before agreements are switched on
// (PlatformSetting.agreementsEnabled).
// =============================================================================

import type { FuelPolicyType } from "@prisma/client";

export const AGREEMENT_VERSION = "v1";
/** Most an owner can add as plain text. */
export const MAX_OWNER_CLAUSES = 3000;

export interface AgreementFacts {
  reference: string;
  owner: { name: string; business: string | null; registration: string | null };
  renter: { name: string };
  car: {
    make: string;
    model: string;
    year: number;
    color: string;
    seats: number;
    transmission: string;
    fuelType: string;
    plate: string;
  };
  trip: {
    start: string; // ISO
    end: string; // ISO
    days: number;
    place: string;
    withDriver: boolean;
    scope: "IN_CITY" | "OUTSIDE_CITY" | null;
  };
  money: {
    currency: string;
    rental: number;
    driver: number;
    delivery: number;
    total: number;
    bookingFee: number;
    /** Whether the fee is paid to ZuriDrive online (payments connected). */
    feeOnline: boolean;
    atPickup: number;
    deposit: number;
  };
  fuel: { type: FuelPolicyType | null; refuelFee: number | null };
}

export interface OwnerTerms {
  clauses: string | null;
  pdfName: string | null;
  pdfUrl: string | null;
}

export interface AgreementSection {
  title: string;
  lines: string[];
  /** The owner's own terms, shown as they wrote them. */
  clauses?: string;
  pdf?: { name: string; url: string };
}

type Values = Record<string, string | number>;

export interface RenderOptions {
  /** Translator for messages agreement.<version>. */
  t: (key: string, values?: Values) => string;
  /** Translator for messages enum, e.g. "transmission.AUTOMATIC". */
  tEnum: (key: string) => string;
  money: (amount: number, currency: string) => string;
  date: (iso: string) => string;
  /** The plate is shown once the booking is confirmed. */
  showPlate: boolean;
  /** When the renter accepted; null in the preview. */
  acceptedAt: string | null;
  /** When the booking was confirmed, if it has been. */
  confirmedAt: string | null;
}

export function agreementSections(f: AgreementFacts, own: OwnerTerms, o: RenderOptions): AgreementSection[] {
  const { t } = o;
  const m = (n: number) => o.money(n, f.money.currency);

  const parties = [
    f.owner.business ? t("ownerBusiness", { business: f.owner.business, name: f.owner.name }) : t("owner", { name: f.owner.name }),
    ...(f.owner.registration ? [t("ownerRegistration", { number: f.owner.registration })] : []),
    t("renter", { name: f.renter.name }),
  ];

  const car = [
    t("car", { make: f.car.make, model: f.car.model, year: f.car.year, color: f.car.color }),
    t("carDetails", {
      seats: f.car.seats,
      transmission: o.tEnum(`transmission.${f.car.transmission}`),
      fuel: o.tEnum(`fuelType.${f.car.fuelType}`),
    }),
    o.showPlate ? t("plate", { plate: f.car.plate }) : t("plateLater"),
  ];

  const trip = [
    t("period", { start: o.date(f.trip.start), end: o.date(f.trip.end), days: f.trip.days }),
    t("place", { place: f.trip.place }),
    f.trip.withDriver ? t("withDriver") : t("noDriver"),
    ...(f.trip.scope === "IN_CITY" ? [t("inCity")] : f.trip.scope === "OUTSIDE_CITY" ? [t("outsideCity")] : []),
  ];

  const money = [
    t("rental", { amount: m(f.money.rental) }),
    ...(f.money.driver > 0 ? [t("driver", { amount: m(f.money.driver) })] : []),
    ...(f.money.delivery > 0 ? [t("delivery", { amount: m(f.money.delivery) })] : []),
    t("total", { amount: m(f.money.total) }),
    f.money.feeOnline
      ? t("feeOnline", { amount: m(f.money.bookingFee) })
      : t("feeNotCharged", { amount: m(f.money.bookingFee) }),
    t("atPickup", { amount: m(f.money.atPickup) }),
    f.money.deposit > 0 ? t("deposit", { amount: m(f.money.deposit) }) : t("noDeposit"),
  ];

  const fuelType = f.fuel.type ?? "OWNER_HANDLES";
  const fuel = [
    t(`fuel_${fuelType}`),
    ...(fuelType === "FULL_TO_FULL" && f.fuel.refuelFee ? [t("refuelFee", { amount: m(f.fuel.refuelFee) })] : []),
  ];

  const clauses = own.clauses?.trim() || null;
  const ownerTerms: AgreementSection = {
    title: t("s10Title"),
    lines: [
      ...(clauses ? [t("clauses")] : []),
      ...(own.pdfName && own.pdfUrl ? [t("pdf", { name: own.pdfName })] : []),
      ...(!clauses && !own.pdfUrl ? [t("noOwnerTerms")] : []),
    ],
    ...(clauses ? { clauses } : {}),
    ...(own.pdfName && own.pdfUrl ? { pdf: { name: own.pdfName, url: own.pdfUrl } } : {}),
  };

  return [
    { title: t("s1Title"), lines: parties },
    { title: t("s2Title"), lines: car },
    { title: t("s3Title"), lines: trip },
    { title: t("s4Title"), lines: money },
    { title: t("s5Title"), lines: fuel },
    { title: t("s6Title"), lines: [t("s6p1"), t("s6p2"), t("s6p3")] },
    { title: t("s7Title"), lines: [t("s7p1"), t("s7p2"), t("s7p3")] },
    { title: t("s8Title"), lines: [t("s8p1"), t("s8p2")] },
    { title: t("s9Title"), lines: [t("s9p1")] },
    ownerTerms,
    { title: t("s11Title"), lines: [t("s11p1")] },
    { title: t("s12Title"), lines: [t("s12p1")] },
    {
      title: t("s13Title"),
      lines: [
        o.acceptedAt ? t("renterAccepted", { date: o.date(o.acceptedAt) }) : t("renterWillAccept"),
        t("ownerOffers"),
        ...(o.confirmedAt ? [t("confirmedOn", { date: o.date(o.confirmedAt) })] : []),
      ],
    },
  ];
}

/** "9 Dec 2026" in the reader's language, on Kigali's calendar. */
export function agreementDate(locale: string) {
  return (iso: string) =>
    new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Kigali" });
}

/**
 * What the booking wizard is given about a car whose owner uses an agreement:
 * everything except the trip, which the renter is still choosing, and the
 * plate, which is shown only once a booking is confirmed.
 */
export interface AgreementListing {
  owner: AgreementFacts["owner"];
  car: Omit<AgreementFacts["car"], "plate">;
  fuel: AgreementFacts["fuel"];
  currency: string;
  terms: OwnerTerms;
}

/** The facts for the wizard's preview, from the listing and the trip so far. */
export function previewFacts(
  l: AgreementListing,
  trip: {
    renterName: string;
    start: Date;
    end: Date;
    place: string;
    withDriver: boolean;
    scope: "IN_CITY" | "OUTSIDE_CITY" | null;
    feeOnline: boolean;
    pricing: {
      durationDays: number;
      baseAmount: number;
      driverSurchargeTotal: number;
      deliveryFee: number;
      subtotalBeforeDeposit: number;
      commissionAmount: number;
      depositAmount: number;
    };
  },
): AgreementFacts {
  const p = trip.pricing;
  return {
    reference: "", // No booking yet: the intro says so
    owner: l.owner,
    renter: { name: trip.renterName || "—" },
    car: { ...l.car, plate: "" },
    trip: {
      start: trip.start.toISOString(),
      end: trip.end.toISOString(),
      days: p.durationDays,
      place: trip.place || "—",
      withDriver: trip.withDriver,
      scope: trip.scope,
    },
    money: {
      currency: l.currency,
      rental: p.baseAmount,
      driver: p.driverSurchargeTotal,
      delivery: p.deliveryFee,
      total: p.subtotalBeforeDeposit,
      bookingFee: p.commissionAmount,
      feeOnline: trip.feeOnline,
      atPickup: p.subtotalBeforeDeposit - p.commissionAmount,
      deposit: p.depositAmount,
    },
    fuel: l.fuel,
  };
}
