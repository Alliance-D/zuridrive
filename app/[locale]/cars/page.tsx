// =============================================================================
// ZuriDrive — Car Listings Page (/cars)
// Server component — filters applied server-side via searchParams
// Shows: filter sidebar, results grid, active filter chips
// =============================================================================

import { PagePromotions, loadPromotions } from "@/components/promotions/PagePromotions";
import { getPlatformSettings } from "@/lib/platform-settings";
import { withOwnerScore } from "@/lib/search-order";
import { formatMoney } from '@/lib/currency';
import { Suspense } from "react";
import { getEnumLabeller } from "@/lib/enum-labels";
import { getTranslations } from "next-intl/server";
import { formatEnumLabel } from "@/lib/labels";
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";
import CarCardGrid from "@/components/car-card-grid";
import CarsFilterSidebar from "@/components/cars-filter-sidebar";
import { prisma } from "@/lib/prisma";
import type { Metadata } from "next";
import type { CarCategory, TransmissionType } from "@prisma/client";
import { MapPin, Calendar, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { CAR_CARD_INCLUDE } from "@/lib/car-card";
import { formatDate } from "@/lib/dates";
import { OCCUPYING_BOOKING_STATUSES } from "@/lib/booking/availability";
import { EVERY_DAY, dayKey, dayStart, tripDayKeys, weekdayOfKey } from "@/lib/booking/weekdays";
import { hoursUntil } from "@/lib/booking/notice";

export const metadata: Metadata = {
  title: "Browse Cars",
  description: "Browse verified rental cars across Rwanda. Filter by price, type, location and more.",
};

// Parse and validate filter values from URL searchParams
interface FilterParams {
  /// ISO country code of the market to browse. Absent means every live market.
  country?: string;
  location?: string;
  type?: string;        // day | week | month
  from?: string;
  to?: string;
  category?: CarCategory;
  transmission?: TransmissionType;
  fuelType?: string;
  minPrice?: number;
  maxPrice?: number;
  driver?: boolean;
  page?: number;
}

function parseFilters(params: Record<string, string | string[] | undefined>): FilterParams {
  return {
    country: typeof params.country === "string" ? params.country.toUpperCase() : undefined,
    location: typeof params.location === "string" ? params.location : undefined,
    type: typeof params.type === "string" ? params.type : undefined,
    from: typeof params.from === "string" ? params.from : undefined,
    to: typeof params.to === "string" ? params.to : undefined,
    category: typeof params.category === "string" ? params.category as CarCategory : undefined,
    transmission: typeof params.transmission === "string" ? params.transmission as TransmissionType : undefined,
    fuelType: typeof params.fuelType === "string" ? params.fuelType : undefined,
    minPrice: typeof params.minPrice === "string" ? parseInt(params.minPrice) : undefined,
    maxPrice: typeof params.maxPrice === "string" ? parseInt(params.maxPrice) : undefined,
    driver: params.driver === "true",
    page: typeof params.page === "string" ? Math.max(1, parseInt(params.page)) : 1,
  };
}

const PAGE_SIZE = 12;

async function getCars(filters: FilterParams) {
  try {
    const where: Record<string, unknown> = {
      status: "LIVE",
      isActive: true,
      // Never show a listing from a market that is not trading. A country is
      // switched on when it is ready, and until then its cars are invisible
      // however they were created.
      country: { isActive: true },
    };

    // Which market. Filtered on the car's country rather than the visitor's,
    // because what matters is where they want to drive: somebody in Kampala
    // hiring a car in Kigali is the ordinary case here, not an edge one, and
    // guessing from their address would hide exactly what they came for.
    if (filters.country) {
      where.countryCode = filters.country;
    }

    // Category filter
    if (filters.category) where.category = filters.category;

    // Transmission filter
    if (filters.transmission) where.transmission = filters.transmission;

    // Fuel type. The sidebar has always offered this control; the page simply
    // never read it, so choosing a fuel type changed nothing.
    if (filters.fuelType) where.fuelType = filters.fuelType;

    // Driver filter — only show cars with driver option enabled
    if (filters.driver) {
      where.pricing = { driverEnabled: true };
    }

    // Price filter — on per-day in-city rate
    if (filters.minPrice || filters.maxPrice) {
      where.pricing = {
        ...(where.pricing as object ?? {}),
        perDayInCity: {
          ...(filters.minPrice ? { gte: filters.minPrice } : {}),
          ...(filters.maxPrice ? { lte: filters.maxPrice } : {}),
        },
      };
    }

    // Location and dates each need their own OR, so they are collected as
    // separate AND clauses rather than both writing to where.OR — the second
    // would silently overwrite the first, which is how a filter ends up looking
    // applied and doing nothing.
    const and: Record<string, unknown>[] = [];

    // Pickup neighbourhood. A car qualifies if it has an approved pickup point
    // there, or if the owner delivers anywhere — a delivered car is genuinely
    // available in that neighbourhood, so excluding it would hide real options.
    if (filters.location) {
      and.push({
        OR: [
          {
            locations: {
              some: { neighborhoodId: filters.location, isApproved: true },
            },
          },
          { deliverAnywhere: true },
        ],
      });
    }

    // Dates. The definition of "occupied" is lib/booking/availability.ts, and
    // it has to stay the same one: a car that search offers and the booking
    // endpoint then rejects is worse than a car that never appeared.
    if (filters.from && filters.to) {
      const start = new Date(filters.from);
      const end = new Date(filters.to);

      if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && start <= end) {
        and.push({
          bookings: {
            none: {
              status: { in: [...OCCUPYING_BOOKING_STATUSES] },
              startDate: { lte: end },
              endDate: { gte: start },
            },
          },
        });
        and.push({
          availability: {
            none: { startDate: { lte: end }, endDate: { gte: start } },
          },
        });

        // The owner's open weekdays (e.g. weekends only). The trip touches a set
        // of weekdays; a car qualifies if every one of them is open. Prisma has
        // no bitwise filter, so list the masks that contain them (at most 128).
        const need = tripDayKeys(start, end).reduce((m, k) => m | (1 << weekdayOfKey(k)), 0);
        if (need !== 0) {
          const masks = Array.from({ length: EVERY_DAY + 1 }, (_, m) => m).filter((m) => (m & need) === need);
          and.push({ availableWeekdays: { in: masks } });
        }

        // The owner's notice. Search has a date, not a time, so it measures to
        // midday on the pickup day, which is what the date picker books.
        const pickupNoon = new Date(dayStart(dayKey(start)).getTime() + 12 * 60 * 60 * 1000);
        and.push({ minNoticeHours: { lte: Math.max(0, hoursUntil(pickupNoon)) } });

        // A car whose minimum stay is longer than the requested trip cannot be
        // booked for it, so it does not belong in the results.
        const requestedDays = Math.ceil(
          (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
        );
        and.push({
          OR: [
            { minBookingDays: null },
            { minBookingDays: { lte: Math.max(requestedDays, 1) } },
          ],
        });
      }
    }

    if (and.length > 0) where.AND = and;

    const page = filters.page ?? 1;
    const skip = (page - 1) * PAGE_SIZE;

    const settings = await getPlatformSettings();
    const [cars, total] = await Promise.all([
      prisma.car.findMany({
        where,
        include: CAR_CARD_INCLUDE,
        // Featured cars first, unless that's switched off in Featured cars;
        // then by owner score when that's on (lib/search-order.ts).
        orderBy: withOwnerScore(
          settings.rankBySearchScore,
          settings.featuredInSearch ? [{ isFeatured: "desc" }] : [],
          [{ publishedAt: "desc" }],
        ),
        take: PAGE_SIZE,
        skip,
      }),
      prisma.car.count({ where }),
    ]);

    return { cars, total, totalPages: Math.ceil(total / PAGE_SIZE) };
  } catch {
    return { cars: [], total: 0, totalPages: 0 };
  }
}

interface CarsPageProps {
  params: { locale: string };
  searchParams: Record<string, string | string[] | undefined>;
}

export default async function CarsPage({ params, searchParams }: CarsPageProps) {
  const t = await getTranslations({ locale: params.locale, namespace: "cars" });
  const filters = parseFilters(searchParams);

  // filters.location is a neighbourhood id. The heading needs its name, and a
  // stale or invented id should simply read as no location rather than
  // printing a cuid at the top of the page.
  const locationName = filters.location
    ? (
        await prisma.neighborhood
          .findUnique({
            where: { id: filters.location },
            select: { name: true },
          })
          .catch(() => null)
      )?.name ?? null
    : null;
  const { cars, total, totalPages } = await getCars(filters);

  // Only markets that are trading. The sidebar hides the control entirely when
  // there is one, so this is empty of consequence until a second opens.
  const liveMarkets = await prisma.country.findMany({
    where: { isActive: true },
    select: { code: true, name: true },
    orderBy: { displayOrder: "asc" },
  });
  const currentPage = filters.page ?? 1;

  const promos = await loadPromotions("cars", params.locale);

  return (
    <div className="min-h-screen bg-bone">
      <Navbar />

      {/* Search summary: where and when, as chosen on the home page. */}
      <div className="border-b border-sand-dark bg-white pt-[var(--nav-height)]">
        <div className="container flex flex-wrap items-center gap-2 py-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-sand-dark px-3.5 py-2 text-sm font-semibold text-ink no-underline hover:border-sand-darker"
          >
            <MapPin size={15} aria-hidden /> {locationName ?? t("anyArea")}
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-sand-dark px-3.5 py-2 text-sm font-semibold text-ink no-underline hover:border-sand-darker"
          >
            <Calendar size={15} aria-hidden />
            {filters.from && filters.to
              ? `${formatDate(new Date(filters.from), params.locale)} – ${formatDate(new Date(filters.to), params.locale)}`
              : t("anyDates")}
          </Link>
        </div>
      </div>

      <PagePromotions banner={promos.banner} popup={promos.popup} className="container pt-6" />

      {/* cars-layout drops this to a single column under 1024px (globals.css). */}
      <div className="container cars-layout grid grid-cols-[260px_1fr] items-start gap-8 pb-16 pt-8">
        <aside className="cars-sidebar sticky top-[calc(var(--nav-height)_+_1rem)]">
          <Suspense fallback={<FilterSidebarSkeleton />}>
            <CarsFilterSidebar
              activeFilters={filters}
              countries={liveMarkets}
              totalResults={total}
            />
          </Suspense>
        </aside>

        <div>
          <h1 className="mb-3 text-[26px] font-bold leading-8 text-ink sm:text-[28px]">
            {t("resultsCount", { count: total })}{" "}
            {locationName ? t("near", { location: locationName }) : t("acrossRwanda")}
            {filters.from && filters.to ? ` ${t("forYourDates")}` : ""}
          </h1>

          <ActiveFilterChips filters={filters} locale={params.locale} />

          <Suspense fallback={<CarCardGrid cars={[]} locale={params.locale} showSkeleton columns={3} />}>
            <CarCardGrid cars={cars} locale={params.locale} columns={3} />
          </Suspense>

          {totalPages > 1 && (
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              filters={filters}
              labels={{ prev: t("prev"), next: t("next") }}
            />
          )}
        </div>
      </div>

      <Footer />
    </div>
  );
}

// --------------------------------------------------------------------------
// ACTIVE FILTER CHIPS
// Shows applied filters as dismissible chips
// --------------------------------------------------------------------------

async function ActiveFilterChips({ filters, locale }: { filters: FilterParams; locale: string }) {
  const t = await getTranslations({ locale, namespace: "cars" });
  const label = await getEnumLabeller(locale);
  const chips: { label: string; removeParam: string }[] = [];

  if (filters.category) chips.push({ label: label("category", filters.category), removeParam: "category" });
  if (filters.transmission) chips.push({ label: label("transmission", filters.transmission), removeParam: "transmission" });
  if (filters.fuelType) chips.push({ label: label("fuelType", filters.fuelType as never), removeParam: "fuelType" });
  if (filters.driver) chips.push({ label: t("comesWithDriver"), removeParam: "driver" });
  if (filters.minPrice) chips.push({ label: t("chipFrom", { amount: formatMoney(filters.minPrice) }), removeParam: "minPrice" });
  if (filters.maxPrice) chips.push({ label: t("chipUpTo", { amount: formatMoney(filters.maxPrice) }), removeParam: "maxPrice" });

  if (chips.length === 0) return <div className="mb-5" />;

  // Each chip is a link to the same search without that one filter.
  const without = (key: string) => {
    const params = new URLSearchParams();
    const all: Record<string, string | undefined> = {
      country: filters.country,
      location: filters.location,
      type: filters.type,
      from: filters.from,
      to: filters.to,
      category: filters.category,
      transmission: filters.transmission,
      fuelType: filters.fuelType,
      driver: filters.driver ? "true" : undefined,
      minPrice: filters.minPrice ? String(filters.minPrice) : undefined,
      maxPrice: filters.maxPrice ? String(filters.maxPrice) : undefined,
    };
    for (const [k, v] of Object.entries(all)) if (v && k !== key) params.set(k, v);
    const qs = params.toString();
    return qs ? `/cars?${qs}` : "/cars";
  };

  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      {chips.map((chip) => (
        <Link
          key={chip.removeParam}
          href={without(chip.removeParam)}
          aria-label={t("removeFilter", { filter: chip.label })}
          className="inline-flex items-center gap-1 rounded-full bg-sand px-2.5 py-1 text-xs font-semibold text-ink no-underline hover:bg-sand-dark"
        >
          {chip.label} <X size={12} aria-hidden />
        </Link>
      ))}
    </div>
  );
}

// --------------------------------------------------------------------------
// PAGINATION
// --------------------------------------------------------------------------

function Pagination({
  currentPage,
  totalPages,
  filters,
  labels,
}: {
  currentPage: number;
  totalPages: number;
  filters: FilterParams;
  labels: { prev: string; next: string };
}) {
  const buildPageUrl = (page: number) => {
    const params = new URLSearchParams();
    if (filters.location) params.set("location", filters.location);
    if (filters.type) params.set("type", filters.type);
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.category) params.set("category", filters.category);
    if (filters.transmission) params.set("transmission", filters.transmission);
    if (filters.driver) params.set("driver", "true");
    if (filters.fuelType) params.set("fuelType", filters.fuelType);
    if (filters.minPrice) params.set("minPrice", String(filters.minPrice));
    if (filters.maxPrice) params.set("maxPrice", String(filters.maxPrice));
    params.set("page", page.toString());
    return `/cars?${params.toString()}`;
  };

  return (
    <div className="mt-[clamp(2rem,4vw,3rem)] flex justify-center gap-2">
      {/* Prev */}
      {currentPage > 1 && (
        <a href={buildPageUrl(currentPage - 1)} className="btn btn-secondary btn-sm">
          ← {labels.prev}
        </a>
      )}

      {/* Page numbers */}
      {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
        const page = Math.max(1, Math.min(totalPages - 4, currentPage - 2)) + i;
        return (
          <a
            key={page}
            href={buildPageUrl(page)}
            className={`btn btn-sm border-[1.5px] ${
              page === currentPage
                ? "border-brand bg-brand text-white"
                : "border-sand-dark bg-white text-ink"
            }`}
          >
            {page}
          </a>
        );
      })}

      {/* Next */}
      {currentPage < totalPages && (
        <a href={buildPageUrl(currentPage + 1)} className="btn btn-secondary btn-sm">
          {labels.next} →
        </a>
      )}
    </div>
  );
}

// --------------------------------------------------------------------------
// SKELETONS
// --------------------------------------------------------------------------

function FilterSidebarSkeleton() {
  return (
    <div className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
      {[140, 100, 120, 100, 140].map((w, i) => (
        <div key={i} className="skeleton mb-4 h-4" style={{ width: w }} />
      ))}
    </div>
  );
}
