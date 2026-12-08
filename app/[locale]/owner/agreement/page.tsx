/**
 * /owner/agreement — the owner's rental agreement: on or off, their own terms
 * (text or PDF), and a preview filled in with one of their cars. Only while a
 * Super Admin has agreements switched on. See lib/agreement.ts.
 */

import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireOwnerProfile } from "@/lib/owner";
import { prisma } from "@/lib/db";
import { getPlatformSettings } from "@/lib/platform-settings";
import { calculateBookingPrice } from "@/lib/booking/pricing";
import { getCommissionRateForOwner } from "@/lib/subscriptions/limits";
import { paymentsEnabled } from "@/lib/payments";
import { agreementFacts } from "@/lib/agreement";
import { dayKey, dayNoon, addDays } from "@/lib/booking/weekdays";
import OwnerAgreementForm from "@/components/agreement/OwnerAgreementForm";

export async function generateMetadata({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "agreement.owner" });
  return { title: `${t("title")} — ZuriDrive` };
}

export default async function OwnerAgreementPage({ params }: { params: { locale: string } }) {
  const { profile } = await requireOwnerProfile();
  if (!(await getPlatformSettings()).agreementsEnabled) notFound();
  const t = await getTranslations({ locale: params.locale, namespace: "agreement.owner" });

  const owner = await prisma.carOwnerProfile.findUniqueOrThrow({
    where: { id: profile.id },
    select: {
      agreementEnabled: true,
      agreementClauses: true,
      agreementPdfUrl: true,
      agreementPdfName: true,
      ownerType: true,
      businessName: true,
      registrationNumber: true,
      user: { select: { name: true } },
    },
  });

  // The preview uses one of the owner's own cars, priced as a three-day trip a
  // week from now, so they see real figures rather than an invented example.
  const car = await prisma.car.findFirst({
    where: { ownerId: profile.id, pricing: { isNot: null } },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
    include: { pricing: true, fuelPolicy: true, country: { select: { currency: true } } },
  });

  let sample = null;
  if (car?.pricing) {
    const start = dayNoon(addDays(dayKey(new Date()), 7));
    const end = dayNoon(addDays(dayKey(start), 3));
    const rate = await getCommissionRateForOwner(profile.id, undefined, car.countryCode);
    const p = car.pricing;
    const pricing = calculateBookingPrice({
      commissionRatePercent: rate,
      tripScope: "IN_CITY",
      startDate: start,
      endDate: end,
      withDriver: false,
      deliveryFee: 0,
      pricingMatrix: {
        perDayInCity: p.perDayInCity,
        perDayOutsideCity: p.perDayOutsideCity,
        perWeekInCity: p.perWeekInCity,
        perWeekOutsideCity: p.perWeekOutsideCity,
        perMonth: p.perMonth,
        driverSurchargePerDay: p.driverSurchargePerDay ?? 0,
        depositAmount: p.depositAmount ?? 0,
        depositEnabled: p.depositEnabled,
      },
    });
    sample = agreementFacts({
      reference: "",
      renterName: t("sampleRenter"),
      car: { ...car, owner },
      currency: car.country.currency,
      start,
      end,
      place: t("samplePlace"),
      withDriver: false,
      scope: "IN_CITY",
      pricing,
      feeOnline: paymentsEnabled(),
    });
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-[28px] font-bold leading-tight text-ink">{t("title")}</h1>
      <p className="mb-6 mt-1 text-[15px] text-ink-soft">{t("sub")}</p>
      <OwnerAgreementForm
        initial={{
          enabled: owner.agreementEnabled,
          clauses: owner.agreementClauses ?? "",
          pdfUrl: owner.agreementPdfUrl,
          pdfName: owner.agreementPdfName,
        }}
        sample={sample}
      />
    </div>
  );
}
