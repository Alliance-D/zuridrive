// =============================================================================
// ZuriDrive — Car Detail Page (/cars/[id])
// Server component — all data fetched server-side
// Sections: photo gallery, specs, pricing table, fuel policy, availability,
//           owner profile snippet, reviews breakdown, sticky Book Now CTA
// =============================================================================

import { PagePromotions, loadPromotions } from "@/components/promotions/PagePromotions";
import { notFound } from "next/navigation";
import { getEnumLabeller, type EnumLabeller } from "@/lib/enum-labels";
import { getTranslations } from "next-intl/server";
import { OwnerTierBadge } from "@/components/owner/OwnerTierBadge";
import { activeOwnerTerms } from "@/lib/agreement";
import { ownerDisplayName } from "@/lib/owner-identity"
import { getDepositCopy } from "@/lib/deposit-copy";
import { formatEnumLabel } from "@/lib/labels";
import type { Metadata } from "next";
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";
import CarGallery from "@/components/car-gallery";
import ReviewsSection from "@/components/reviews-section";
import BookNowBar from "@/components/book-now-bar";
import { prisma } from "@/lib/prisma";
import { formatMoney } from "@/lib/currency";
import { perDayRates } from "@/lib/booking/pricing";
import { EVERY_DAY, WEEKENDS, WEEKDAYS_ONLY, WEEK_ORDER, isOpenWeekday } from "@/lib/booking/weekdays";
import { ROUTES } from "@/lib/routes";
import {
  Star, Users, Fuel, Zap, Settings2, CalendarX, CalendarDays,
  MapPin, Clock, Shield, ChevronRight, Car,
  FileSignature,
} from "lucide-react";
import { Link } from "@/i18n/navigation";

interface CarDetailPageProps {
  params: { id: string; locale: string };
}

async function getCar(id: string) {
  try {
    const car = await prisma.car.findUnique({
      where: { id, status: "LIVE", isActive: true },
      include: {
        photos: { orderBy: { order: "asc" } },
        pricing: true,
        fuelPolicy: true,
        availability: {
          where: { endDate: { gte: new Date() } },
          orderBy: { startDate: "asc" },
        },
        owner: {
          include: {
            user: { select: { name: true, createdAt: true } },
            cars: { where: { status: "LIVE" }, select: { id: true } },
          },
        },
        locations: {
          where: { isApproved: true },
          include: { neighborhood: true },
        },
        reviews: {
          where: { isVisible: true },
          include: {
            client: { select: { name: true, profilePhoto: true } },
            reply: { include: { author: { select: { name: true } } } },
          },
          orderBy: { createdAt: "desc" },
        },
        _count: { select: { bookings: true } },
      },
    });
    return car;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: CarDetailPageProps): Promise<Metadata> {
  const car = await getCar(params.id);
  if (!car) return { title: "Car Not Found" };

  return {
    title: `${car.year} ${car.make} ${car.model}`,
    description: `Rent a ${car.year} ${car.make} ${car.model} in Rwanda. ${car.category} · ${car.transmission} · ${car.seatingCapacity} seats. Book securely on ZuriDrive.`,
  };
}

export default async function CarDetailPage({ params }: CarDetailPageProps) {
  const t = await getTranslations({ locale: params.locale, namespace: "carDetail" });
  const label = await getEnumLabeller(params.locale);
  const td = await getTranslations({ locale: params.locale, namespace: "deposit" });
  const tTier = await getTranslations({ locale: params.locale, namespace: "ownerTier" });
  const car = await getCar(params.id);
  if (!car) notFound();

  const pricing = car.pricing;
  const rates = pricing ? perDayRates(pricing) : null;
  /** "Save 13%" when a longer-trip price is cheaper per day than the daily one. */
  const saving = (perDay: number, daily: number) =>
    daily > 0 && perDay > 0 && perDay < daily ? t("savePct", { pct: Math.round(((daily - perDay) / daily) * 100) }) : null;
  const fuelPolicy = car.fuelPolicy;

  // The owner's limits, said up front so renters know before choosing dates.
  // Only shown when the owner has set any.
  const tDays = await getTranslations({ locale: params.locale, namespace: "days" });
  const dayLong = [
    tDays("sunday"), tDays("monday"), tDays("tuesday"), tDays("wednesday"),
    tDays("thursday"), tDays("friday"), tDays("saturday"),
  ];
  const limits = [
    car.availableWeekdays === WEEKENDS
      ? t("availWeekends")
      : car.availableWeekdays === WEEKDAYS_ONLY
        ? t("availWeekdays")
        : (car.availableWeekdays & EVERY_DAY) !== EVERY_DAY
          ? t("availDays", {
              days: WEEK_ORDER.filter((d) => isOpenWeekday(car.availableWeekdays, d)).map((d) => dayLong[d]).join(", "),
            })
          : null,
    car.minNoticeHours > 0 ? t("availNotice", { count: car.minNoticeHours }) : null,
    (car.minBookingDays ?? 1) > 1 ? t("availMinDays", { count: car.minBookingDays ?? 1 }) : null,
  ].filter((x): x is string => Boolean(x));

  // Calculate average ratings
  const reviews = car.reviews;
  const avgRatings = reviews.length > 0 ? {
    overall: reviews.reduce((s, r) => s + r.overallRating, 0) / reviews.length,
    cleanliness: reviews.reduce((s, r) => s + r.cleanlinessRating, 0) / reviews.length,
    comfort: reviews.reduce((s, r) => s + r.comfortRating, 0) / reviews.length,
    value: reviews.reduce((s, r) => s + r.valueRating, 0) / reviews.length,
    communication: reviews.reduce((s, r) => s + r.communicationRating, 0) / reviews.length,
  } : null;

  const ownerMemberSince = new Date(car.owner.user.createdAt).getFullYear();

  const firstPlace = car.locations[0];
  const area = firstPlace?.neighborhood
    ? `${firstPlace.neighborhood.name}, ${firstPlace.neighborhood.city}`
    : firstPlace?.name ?? null;

  const promos = await loadPromotions("car", params.locale);

  return (
    <div className="min-h-screen bg-bone">
      <Navbar />

      <div className="container pb-16 pt-[calc(var(--nav-height)+1.5rem)]">
        <PagePromotions banner={promos.banner} popup={promos.popup} className="mb-5" />
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-1.5 text-[13px] text-ink-soft">
          <Link href={ROUTES.cars} className="hover:text-brand">{t("crumbCars")}</Link>
          <ChevronRight size={13} aria-hidden />
          <Link href={`${ROUTES.cars}?category=${car.category}`} className="hover:text-brand">
            {label("category", car.category)}
          </Link>
          <ChevronRight size={13} aria-hidden />
          <span className="text-ink">{car.make} {car.model}</span>
        </nav>

        {/* Title */}
        <div className="mb-5">
          <h1 className="mb-2 text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight text-ink">
            {car.make} {car.model} {car.year}
            {car.color ? <span className="text-ink-soft"> · {car.color}</span> : null}
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink">
            {avgRatings && (
              <span className="flex items-center gap-1 font-semibold">
                <Star size={15} fill="var(--color-accent)" color="var(--color-accent)" aria-hidden />
                {avgRatings.overall.toFixed(1)}
                <span className="font-normal text-ink-soft">({t("reviewCount", { count: reviews.length })})</span>
              </span>
            )}
            <span className="text-ink-soft">{t("tripsCompleted", { count: car._count.bookings })}</span>
            {area && (
              <span className="flex items-center gap-1 text-ink-soft">
                <MapPin size={14} aria-hidden /> {area}
              </span>
            )}
            {car.isFeatured && (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-ink">
                <Star size={11} fill="currentColor" aria-hidden /> {t("featuredListing")}
              </span>
            )}
          </div>
        </div>

        <CarGallery photos={car.photos} carName={`${car.make} ${car.model}`} />

        <div className="car-detail-grid mt-8 grid grid-cols-[1fr_380px] items-start gap-10">
          {/* ---- LEFT COLUMN ---- */}
          <div className="min-w-0">
            {/* Specs */}
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { icon: <Users size={18} />, label: t("specSeats"), value: t("passengers", { count: car.seatingCapacity }) },
                { icon: <Settings2 size={18} />, label: t("specTransmission"), value: label("transmission", car.transmission) },
                { icon: car.fuelType === "ELECTRIC" ? <Zap size={18} /> : <Fuel size={18} />, label: t("specFuel"), value: label("fuelType", car.fuelType) },
                { icon: <Car size={18} />, label: t("specCategory"), value: label("category", car.category) },
              ].map((spec) => (
                <div key={spec.label} className="flex items-center gap-3 rounded-2xl border border-sand-dark bg-white px-4 py-3.5">
                  <span className="shrink-0 text-brand">{spec.icon}</span>
                  <div className="min-w-0">
                    <p className="text-xs text-ink-soft">{spec.label}</p>
                    <p className="truncate text-sm font-bold text-ink">{spec.value}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Host */}
            <div className="mb-10 flex items-center gap-4 rounded-2xl border border-sand-dark bg-white p-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-wash text-lg font-bold text-brand">
                {ownerDisplayName(car.owner).charAt(0)}
              </div>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-base font-bold text-ink">
                  {t("hostedBy", { name: ownerDisplayName(car.owner) })}
                  <OwnerTierBadge
                    tier={car.owner.tier}
                    labels={{ top: tTier("top"), rising: tTier("rising") }}
                    className="border border-sand-dark shadow-none"
                  />
                </p>
                <p className="text-[13px] text-ink-soft">
                  {[
                    t("carsListed", { count: car.owner.cars.length }),
                    t("memberSince", { year: ownerMemberSince }),
                    car.owner.avgResponseTimeMinutes
                      ? car.owner.avgResponseTimeMinutes < 60
                        ? t("respondsIn", { minutes: car.owner.avgResponseTimeMinutes })
                        : t("respondsInHours", { hours: Math.round(car.owner.avgResponseTimeMinutes / 60) })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </div>

            {/* ---- PRICING TABLE ---- */}
            {pricing && rates && (
              <section className="mb-10 border-t border-sand-dark pt-8">
                <SectionHeading>{t("pricing")}</SectionHeading>
                {limits.length > 0 && (
                  <p className="mb-4 flex items-start gap-2 rounded-xl bg-brand-wash px-4 py-3 text-sm font-medium text-brand">
                    <CalendarDays size={16} className="mt-0.5 shrink-0" aria-hidden />
                    <span>{limits.join(" · ")}</span>
                  </p>
                )}
                <div className="overflow-hidden rounded-2xl border border-sand-dark bg-white">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-bone">
                        <th className={TH}>{t("period")}</th>
                        <th className={TH}>{t("inCity")}</th>
                        <th className={TH}>{t("outsideCity")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <PricingRow
                        period={t("perDayLabel")}
                        hint={t("tierShort")}
                        inCity={t("rateSlashDay", { amount: formatMoney(rates.dayInCity) })}
                        outside={t("rateSlashDay", { amount: formatMoney(rates.dayOutsideCity) })}
                      />
                      <PricingRow
                        period={t("perWeek")}
                        hint={t("tierWeek")}
                        inCity={t("rateSlashDay", { amount: formatMoney(rates.weekInCity) })}
                        inCityHint={saving(rates.weekInCity, rates.dayInCity)}
                        outside={t("rateSlashDay", { amount: formatMoney(rates.weekOutsideCity) })}
                        outsideHint={saving(rates.weekOutsideCity, rates.dayOutsideCity)}
                      />
                      <tr>
                        <td className={TD}>
                          <span className="font-semibold">{t("perMonth")}</span>
                          <span className="mt-0.5 block text-xs text-ink-soft">{t("tierMonthAnywhere")}</span>
                        </td>
                        <td className={`${TD} text-center`} colSpan={2}>
                          <span className="text-base font-bold text-ink">{t("rateSlashDay", { amount: formatMoney(rates.month) })}</span>
                          {saving(rates.month, rates.dayInCity) && (
                            <span className="mt-0.5 block text-xs text-brand">{saving(rates.month, rates.dayInCity)}</span>
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  {pricing.driverEnabled && pricing.driverSurchargePerDay && (
                    <div className="flex items-center gap-2 border-t border-sand-dark bg-bone px-5 py-3 text-sm text-ink-soft">
                      <Users size={14} aria-hidden />
                      {t("driverAvailable", { amount: formatMoney(pricing.driverSurchargePerDay) })}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* ---- BEFORE YOU BOOK ---- */}
            <section className="mb-10 border-t border-sand-dark pt-8">
              <SectionHeading>{t("beforeYouBook")}</SectionHeading>
              <div className="grid gap-3 sm:grid-cols-3">
                {pricing?.depositEnabled && pricing.depositAmount ? (
                  <InfoCard
                    icon={<Shield size={18} />}
                    title={t("depositRequired", { amount: formatMoney(pricing.depositAmount) })}
                    body={td(getDepositCopy().explanationKey)}
                  />
                ) : (
                  <InfoCard icon={<Shield size={18} />} title={t("noDeposit")} body={t("noDepositBody")} />
                )}
                {fuelPolicy && (
                  <FuelPolicyCard
                    policy={fuelPolicy.type}
                    refuelingFee={fuelPolicy.refuelingFee}
                    label={label}
                    t={t}
                  />
                )}
                <InfoCard icon={<CalendarX size={18} />} title={t("cancelTitle")} body={t("cancelBody")} />
              </div>
            </section>

            {/* ---- PICKUP LOCATIONS ---- */}
            {car.locations.length > 0 && (
              <section className="mb-10 border-t border-sand-dark pt-8">
                <SectionHeading>{t("pickupLocations")}</SectionHeading>
                <div className="grid gap-3 sm:grid-cols-2">
                  {car.locations.map((loc) => (
                    <div key={loc.id} className="flex items-start gap-3 rounded-2xl border border-sand-dark bg-white p-4">
                      <MapPin size={17} className="mt-0.5 shrink-0 text-brand" aria-hidden />
                      <div>
                        <p className="text-sm font-bold text-ink">{loc.name}</p>
                        {loc.neighborhood && <p className="text-xs text-ink-soft">{loc.neighborhood.name}</p>}
                        {loc.description && <p className="mt-1 text-sm text-ink-soft">{loc.description}</p>}
                        {loc.deliveryFee && loc.deliveryFee > 0 && (
                          <p className="mt-1 text-xs font-semibold text-brand">
                            {t("deliveryFeeAdd", { amount: formatMoney(loc.deliveryFee) })}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* ---- REVIEWS ---- */}
            <div className="border-t border-sand-dark pt-8">
              <ReviewsSection reviews={reviews} avgRatings={avgRatings} locale={params.locale} />
            </div>
          </div>

          {/* ---- RIGHT COLUMN — Booking widget (desktop only) ---- */}
          <div className="hide-mobile sticky top-[calc(var(--nav-height)_+_1.5rem)]">
            <BookingWidget car={car} locale={params.locale} />
          </div>
        </div>
      </div>

      {/* Mobile sticky Book Now bar */}
      <BookNowBar carId={car.id} startingPrice={pricing?.perDayInCity} />

      <Footer />
    </div>
  );
}

// --------------------------------------------------------------------------
// SUB-COMPONENTS
// --------------------------------------------------------------------------

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-4 font-sans text-xl font-bold tracking-[-0.01em] text-ink">
      {children}
    </h2>
  );
}

// Shared cell classes. These were CSSProperties objects spread into every
// cell, which is why the pricing table had to be migrated as one unit — the
// constants and their call sites only make sense together.
const TH = "border-b border-sand-dark px-3 py-3 text-left text-xs font-semibold text-ink-soft sm:px-5";
const TD = "border-b border-sand-dark px-3 py-3.5 text-sm text-ink sm:px-5";
/** Lets "RWF 50,000/umunsi" wrap before the slash on a narrow phone. */
const wrapAtSlash = (s: string) => s.replace("/", "\u200b/");

function PricingRow({
  period, hint, inCity, inCityHint, outside, outsideHint,
}: {
  period: string;
  hint?: string;
  inCity: string;
  inCityHint?: string | null;
  outside: string;
  outsideHint?: string | null;
}) {
  return (
    <tr>
      <td className={TD}>
        <span className="font-semibold">{period}</span>
        {hint && <span className="mt-0.5 block text-xs text-ink-soft">{hint}</span>}
      </td>
      <td className={TD}>
        <span className="font-bold">{wrapAtSlash(inCity)}</span>
        {inCityHint && <span className="mt-0.5 block text-xs text-brand">{inCityHint}</span>}
      </td>
      <td className={TD}>
        <span className="font-bold">{wrapAtSlash(outside)}</span>
        {outsideHint && <span className="mt-0.5 block text-xs text-brand">{outsideHint}</span>}
      </td>
    </tr>
  );
}

function InfoCard({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-sand-dark bg-white p-4">
      <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-brand-wash text-brand">{icon}</span>
      <p className="mb-1 text-sm font-bold text-ink">{title}</p>
      <p className="text-[13px] leading-5 text-ink-soft">{body}</p>
    </div>
  );
}

/**
 * The label comes from the enum labeller and the description from the
 * carDetail namespace, rather than the table of English literals this used to
 * hold. Both are passed in because this is a module-level function.
 */
function FuelPolicyCard({
  policy,
  refuelingFee,
  label,
  t,
}: {
  policy: string;
  refuelingFee: number | null;
  label: EnumLabeller;
  t: (key: string, values?: Record<string, string | number>) => string;
}) {
  const DESCRIPTION: Record<string, string> = {
    FULL_TO_FULL: refuelingFee
      ? t("fuelFullToFullFee", { amount: formatMoney(refuelingFee) })
      : t("fuelFullToFull"),
    SAME_LEVEL: t("fuelSameLevel"),
    FREE_TANK: t("fuelFreeTank"),
    OWNER_HANDLES: t("fuelOwnerHandles"),
  };

  const key = policy in DESCRIPTION ? policy : "OWNER_HANDLES";

  return <InfoCard icon={<Fuel size={18} />} title={label("fuelPolicy", key)} body={DESCRIPTION[key]} />;
}

// Desktop booking widget — mirrored in the booking flow (Step 3)
async function BookingWidget({ car, locale }: { locale: string; car: Parameters<typeof CarDetailPage>[0]["params"] extends { id: string } ? Awaited<ReturnType<typeof getCar>> : never }) {
  const t = await getTranslations({ locale, namespace: "carDetail" });
  const directSettlement = getDepositCopy().heldBy === "owner";
  if (!car) return null;
  const tAgreement = await getTranslations({ locale, namespace: "agreement.ui" });
  const usesAgreement = (await activeOwnerTerms(car.ownerId)) !== null;
  const pricing = car.pricing;

  return (
    <div className="rounded-[1.25rem] border border-sand-dark bg-white p-6 shadow-[var(--shadow-lg)]">
      <div className="mb-5">
        {pricing ? (
          <>
            <span className="text-[28px] font-bold leading-8 text-ink">
              {formatMoney(pricing.perDayInCity)}
            </span>
            <span className="ml-1.5 text-sm text-ink-soft">{t("perDayInCity")}</span>
          </>
        ) : null}
      </div>

      {/* Booking CTA */}
      <a href={ROUTES.book(car.id)} className="btn btn-primary btn-lg mb-3 w-full justify-center">
        {t("bookThisCar")}
      </a>
      <p className="text-center text-xs leading-5 text-ink-soft">
        {t("noChargeUntilConfirm")}
      </p>
      {usesAgreement && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-sand-dark px-3 py-2.5 text-xs leading-5 text-ink-soft">
          <FileSignature size={14} className="mt-0.5 shrink-0 text-brand" aria-hidden />
          {tAgreement("carNote")}
        </p>
      )}

      <div className="mt-5 flex flex-col gap-3 rounded-2xl bg-brand-wash p-4">
        {/* While ZuriDrive takes no payments the renter pays the owner, and
            the owner holds any deposit — the platform-held wording said the
            opposite of the Damage Deposit section on the same page. */}
        <QuickFact
          icon={<Shield size={14} />}
          text={t(directSettlement ? "quickPaymentDirect" : "quickPayment")}
        />
        <QuickFact icon={<Clock size={14} />} text={t("quickConfirm")} />
        <QuickFact
          icon={<ChevronRight size={14} />}
          text={t(directSettlement ? "quickDepositDirect" : "quickDeposit")}
        />
      </div>
    </div>
  );
}

function QuickFact({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-start gap-2.5 text-[13px] leading-5 text-ink">
      <span className="mt-[0.1rem] shrink-0 text-brand">{icon}</span>
      {text}
    </div>
  );
}
