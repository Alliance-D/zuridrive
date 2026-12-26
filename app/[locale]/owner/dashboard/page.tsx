/**
 * /owner/dashboard — Owner overview
 *
 * Server component. Everything here is derived from real rows:
 *   • Requests waiting for this owner, with Accept / Decline and the real
 *     expiry time (payment confirmed, or request made, + 5 hours, as the cron applies it)
 *   • Today's pickups and returns
 *   • Money, using the same rule as the earnings page: what the renter hands
 *     over at pickup is the rental less the booking fee they already paid
 *   • Each car with its current state
 */

import Image from "next/image";
import { redirect } from "next/navigation";
import { localePath, loginPath } from "@/lib/navigation";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/currency";
import { rentalDueAtPickup } from "@/lib/booking/fee";
import cloudinaryLoader from "@/lib/cloudinary-loader";
import { routes } from "@/lib/routes";
import RequestActions from "@/components/owner/RequestActions";
import OwnerScorecard from "@/components/owner/OwnerScorecard";
import { Car, Plus, Inbox, Star, ArrowRight } from "lucide-react";
import { hoursToMs, requestWindowHours } from "@/lib/booking/request-expiry";

const DAY = 24 * 60 * 60 * 1000;
const TZ = "Africa/Kigali";

export default async function OwnerDashboardPage({ params }: { params: { locale: string } }) {
  const locale = params.locale;
  const t = await getTranslations({ locale, namespace: "owner" });
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect(await loginPath());

  const profile = await prisma.carOwnerProfile.findUnique({
    where: { userId: session.user.id },
    select: { id: true, score: true, scoreBreakdown: true, tier: true },
  });

  // An OWNER with no profile row has not started onboarding yet.
  if (!profile) redirect(await localePath("/owner/onboarding"));

  const now = new Date();
  // The owner's answer window, as the admin has set it.
  const windowHours = await requestWindowHours();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const in30 = new Date(now.getTime() + 30 * DAY);
  const owned = { car: { ownerId: profile.id } };
  const fee = { subtotal: true, commissionAmount: true, depositAmount: true, feeCreditApplied: true } as const;

  const [cars, requests, today, upcoming, completedThisMonth, booked, rating] = await Promise.all([
    prisma.car.findMany({
      where: { ownerId: profile.id },
      select: {
        id: true,
        make: true,
        model: true,
        year: true,
        status: true,
        isActive: true,
        photos: { take: 1, orderBy: { order: "asc" }, select: { url: true } },
        bookings: {
          where: { status: { in: ["CONFIRMED", "ACTIVE"] }, endDate: { gte: now } },
          orderBy: { startDate: "asc" },
          take: 1,
          select: { status: true, startDate: true, endDate: true },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.booking.findMany({
      where: { ...owned, status: "AWAITING_OWNER_CONFIRMATION" },
      select: {
        id: true,
        startDate: true,
        endDate: true,
        paymentConfirmedAt: true,
        createdAt: true,
        ...fee,
        car: {
          select: {
            make: true,
            model: true,
            photos: { take: 1, orderBy: { order: "asc" }, select: { url: true } },
          },
        },
        client: { select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 5,
    }),
    // Handovers today: pickups of confirmed trips, returns of active ones.
    prisma.booking.findMany({
      where: {
        ...owned,
        OR: [
          { status: "CONFIRMED", startDate: { gte: startOfDay(now), lt: endOfDay(now) } },
          { status: "ACTIVE", endDate: { gte: startOfDay(now), lt: endOfDay(now) } },
        ],
      },
      select: {
        id: true,
        status: true,
        startDate: true,
        endDate: true,
        car: { select: { make: true, model: true } },
        client: { select: { name: true } },
      },
    }),
    // Money still to come: only trips not yet picked up. An active trip's
    // money changed hands at pickup.
    prisma.booking.findMany({
      where: { ...owned, status: "CONFIRMED" },
      select: fee,
    }),
    prisma.booking.findMany({
      where: { ...owned, status: "COMPLETED", tripEndedAt: { gte: monthStart } },
      select: fee,
    }),
    prisma.booking.findMany({
      where: {
        ...owned,
        status: { in: ["AWAITING_OWNER_CONFIRMATION", "CONFIRMED", "ACTIVE"] },
        startDate: { lt: in30 },
        endDate: { gt: now },
      },
      select: { startDate: true, endDate: true },
    }),
    prisma.review.aggregate({
      where: { car: { ownerId: profile.id } },
      _avg: { overallRating: true },
      _count: true,
    }),
  ]);

  const earnedThisMonth = completedThisMonth.reduce((s, b) => s + rentalDueAtPickup(b), 0);
  const toCollect = upcoming.reduce((s, b) => s + rentalDueAtPickup(b), 0);
  const liveCars = cars.filter((c) => c.status === "LIVE" && c.isActive).length;
  const bookedDays = booked.reduce((s, b) => {
    const from = Math.max(b.startDate.getTime(), now.getTime());
    const to = Math.min(b.endDate.getTime(), in30.getTime());
    return s + Math.max(0, Math.ceil((to - from) / DAY));
  }, 0);

  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: TZ }).format(now));
  const greeting = hour < 12 ? "greetMorning" : hour < 18 ? "greetAfternoon" : "greetEvening";
  const firstName = (session.user.name ?? "").split(" ")[0];
  const needs = requests.length + today.length;

  const day = (d: Date) =>
    d.toLocaleDateString(locale === "rw" ? "rw-RW" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: TZ });
  const time = (d: Date) =>
    d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.01em] text-ink">
            {firstName ? t(`${greeting}Name`, { name: firstName }) : t(greeting)}
          </h1>
          <p className="mt-1 text-[15px] text-ink-soft">
            {needs > 0 ? t("thingsNeedYou", { count: needs }) : t("nothingNeedsYou")}
          </p>
        </div>
        <Link href={routes.ownerFleetNew} className="btn btn-primary btn-sm">
          <Plus className="h-4 w-4" aria-hidden />
          {t("addACar")}
        </Link>
      </div>

      {/* ── Stats ─────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("earnedThisMonth")} value={formatMoney(earnedThisMonth)} hint={t("earnedHint")} />
        <Stat
          label={t("bookedDaysNext30")}
          value={t("daysOf", { booked: bookedDays, total: liveCars * 30 })}
          hint={t("carsLiveCount", { count: liveCars })}
        />
        <Stat
          label={t("rating")}
          value={rating._count ? rating._avg.overallRating!.toFixed(1) : "–"}
          icon={rating._count ? <Star className="h-5 w-5 fill-accent text-accent" aria-hidden /> : undefined}
          hint={t("reviewCount", { count: rating._count })}
        />
        <Stat label={t("toCollectAtPickup")} value={formatMoney(toCollect)} hint={t("toCollectHint")} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {/* ── Needs you now ───────────────────────────────────────────── */}
        <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">{t("needsYouNow")}</h2>
            {requests.length > 0 && (
              <span className="rounded-full bg-accent/20 px-2.5 py-0.5 text-xs font-semibold text-accent-ink">
                {t("waitingCount", { count: requests.length })}
              </span>
            )}
          </div>

          {requests.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl bg-bone px-4 py-6">
              <Inbox className="h-5 w-5 shrink-0 text-ink-soft" aria-hidden />
              <p className="text-sm text-ink-soft">{t("nothingWaiting")}</p>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {requests.map((b) => {
                const from = b.paymentConfirmedAt ?? b.createdAt;
                const left = Math.max(0, from.getTime() + hoursToMs(windowHours) - now.getTime());
                const mins = Math.round(left / 60000);
                return (
                  <li key={b.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-accent/10 p-3">
                    <CarThumb url={b.car.photos[0]?.url} />
                    {/* min-w: on a phone the text keeps a readable width and
                        Accept / Decline move to their own line, instead of
                        squeezing the text to one word per line. */}
                    <Link href={routes.ownerBookingDetail(b.id)} className="min-w-[12rem] flex-1 no-underline">
                      <p className="truncate text-[15px] font-bold text-ink">
                        {t("wantsYour", { name: b.client.name ?? t("client"), car: b.car.model })}
                      </p>
                      <p className="text-sm text-ink-soft">
                        {day(b.startDate)} – {day(b.endDate)} · {formatMoney(rentalDueAtPickup(b))} {t("atPickupSuffix")}
                      </p>
                      <p className="text-xs font-semibold text-accent-ink">
                        {mins > 0
                          ? t("autoConfirmsIn", { hours: Math.floor(mins / 60), minutes: mins % 60 })
                          : t("autoConfirmingNow")}
                      </p>
                    </Link>
                    <RequestActions bookingId={b.id} />
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* ── Today ───────────────────────────────────────────────────── */}
        <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
          <h2 className="mb-4 text-base font-bold text-ink">{t("today")}</h2>
          {today.length === 0 ? (
            <p className="rounded-xl bg-bone px-4 py-6 text-sm text-ink-soft">{t("noHandoversToday")}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {today
                .map((b) => ({ ...b, at: b.status === "CONFIRMED" ? b.startDate : b.endDate }))
                .sort((a, b) => a.at.getTime() - b.at.getTime())
                .map((b) => (
                  <li key={b.id}>
                    <Link href={routes.ownerBookingDetail(b.id)} className="flex items-start gap-3 no-underline">
                      <span className="rounded-lg bg-brand-wash px-2 py-1 text-xs font-bold text-brand">{time(b.at)}</span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-ink">
                          {t(b.status === "CONFIRMED" ? "handoverTo" : "returnFrom", {
                            car: b.car.model,
                            name: b.client.name ?? t("client"),
                          })}
                        </span>
                        <span className="block text-xs text-ink-soft">
                          {t(b.status === "CONFIRMED" ? "handoverHint" : "returnHint")}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
            </ul>
          )}
        </section>
      </div>

      {/* ── Owner score (lib/owner-score.ts) ─────────────────────────────── */}
      <OwnerScorecard
        locale={locale}
        score={profile.score}
        breakdown={profile.scoreBreakdown}
        tier={profile.tier}
      />

      {/* ── Your cars ───────────────────────────────────────────────────── */}
      {cars.length === 0 ? (
        <section className="rounded-[1.25rem] border border-sand-dark bg-white p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-brand-wash">
            <Car className="h-5 w-5 text-brand" aria-hidden />
          </div>
          <h2 className="text-base font-bold text-ink">{t("noCarListedYet")}</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">{t("noCarListedHint")}</p>
          <Link href={routes.ownerFleetNew} className="btn btn-primary btn-sm mt-4">
            <Plus className="h-4 w-4" aria-hidden />
            {t("listFirstCar")}
          </Link>
        </section>
      ) : (
        <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">{t("yourCars")}</h2>
            <Link href="/owner/fleet" className="flex items-center gap-1 text-sm font-semibold text-brand no-underline">
              {t("manageCars")} <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {cars.map((c) => {
              const next = c.bookings[0];
              const onTrip = next?.status === "ACTIVE";
              const state =
                c.status === "LIVE" && !c.isActive
                  ? { key: "stateHidden", tone: "bg-bone text-ink-soft" }
                  : c.status === "LIVE"
                    ? onTrip
                      ? { key: "stateOnTrip", tone: "bg-info-bg text-info" }
                      : { key: "stateLive", tone: "bg-brand-wash text-brand" }
                    : c.status === "PENDING_APPROVAL"
                      ? { key: "stateReview", tone: "bg-accent/20 text-accent-ink" }
                      : c.status === "DRAFT"
                        ? { key: "stateDraft", tone: "bg-bone text-ink-soft" }
                        : { key: "stateSuspended", tone: "bg-danger-bg text-danger" };
              return (
                <li key={c.id}>
                  <Link
                    href={`/owner/fleet/${c.id}/edit`}
                    className="flex items-center gap-3 rounded-xl border border-sand-dark p-3 no-underline hover:border-brand"
                  >
                    <CarThumb url={c.photos[0]?.url} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-ink">
                        {c.make} {c.model}
                      </span>
                      <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${state.tone}`}>
                        {t(state.key)}
                      </span>
                      <span className="block text-xs text-ink-soft">
                        {onTrip
                          ? t("backOn", { date: day(next.endDate) })
                          : next
                            ? t("nextTrip", { date: day(next.startDate) })
                            : c.status === "PENDING_APPROVAL"
                              ? t("reviewHint")
                              : t("noTripsBooked")}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, hint, icon }: { label: string; value: string; hint?: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
      <p className="text-[13px] text-ink-soft">{label}</p>
      <p className="mt-1 flex items-center gap-1.5 text-[26px] font-bold leading-8 text-ink">
        {value}
        {icon}
      </p>
      {hint && <p className="mt-1 text-xs text-ink-soft">{hint}</p>}
    </div>
  );
}

function CarThumb({ url }: { url?: string }) {
  return url ? (
    <Image loader={cloudinaryLoader} src={url} alt="" width={72} height={52} className="h-[52px] w-[72px] shrink-0 rounded-lg object-cover" />
  ) : (
    <span className="flex h-[52px] w-[72px] shrink-0 items-center justify-center rounded-lg bg-bone">
      <Car className="h-5 w-5 text-ink-soft" aria-hidden />
    </span>
  );
}

/** Midnight in Kigali (UTC+2, no daylight saving) for the day containing d. */
function startOfDay(d: Date): Date {
  const k = new Date(d.getTime() + 2 * 60 * 60 * 1000);
  return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - 2 * 60 * 60 * 1000);
}

function endOfDay(d: Date): Date {
  return new Date(startOfDay(d).getTime() + DAY);
}
