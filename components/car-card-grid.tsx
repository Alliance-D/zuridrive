// =============================================================================
// ZuriDrive — Car Card & Car Card Grid
// Reusable car listing card — used on homepage, search results, owner dashboard
// Server component — all data passed as props, no client fetching
// =============================================================================

import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { getEnumLabeller } from "@/lib/enum-labels";
import { Star, MapPin, Users, Fuel, Zap, Cog } from "lucide-react";
import { formatMoney } from "@/lib/currency";
import { ROUTES } from "@/lib/routes";
import { OwnerTierBadge } from "@/components/owner/OwnerTierBadge";
import type { Car, CarPhoto, PricingMatrix, CarOwnerProfile, User, Review } from "@prisma/client";

// Shape of car data expected by the card
type CarWithDetails = Car & {
  photos: CarPhoto[];
  pricing: PricingMatrix | null;
  owner: CarOwnerProfile & {
    user: Pick<User, "name">;
  };
  reviews: Pick<Review, "overallRating">[];
  _count: { bookings: number };
  /** First approved pickup point. Optional: not every query loads it. */
  locations?: { name: string; neighborhood: { name: string; city: string } | null }[];
};

// The locale is threaded down rather than resolved here: these are server
// components, so there is no hook context, and getTranslations() without an
// explicit locale renders English inside a translated page.
interface CarCardProps {
  car: CarWithDetails;
  locale: string;
}

interface CarCardGridProps {
  cars: CarWithDetails[];
  locale: string;
  columns?: 2 | 3 | 4; // Grid columns on desktop
  showSkeleton?: boolean;
}

// --------------------------------------------------------------------------
// CAR CARD
// --------------------------------------------------------------------------

export async function CarCard({ car, locale }: CarCardProps) {
  const t = await getTranslations({ locale, namespace: "cars" });
  const tTier = await getTranslations({ locale, namespace: "ownerTier" });
  const label = await getEnumLabeller(locale);
  const coverPhoto = car.photos[0];
  const pricing = car.pricing;

  // Calculate average rating
  const avgRating =
    car.reviews.length > 0
      ? car.reviews.reduce((sum, r) => sum + r.overallRating, 0) / car.reviews.length
      : null;

  // Starting price — cheapest rate available
  const startingPrice = pricing?.perDayInCity ?? null;

  const place = car.locations?.[0];
  const placeLabel = place
    ? place.neighborhood
      ? `${place.neighborhood.name}, ${place.neighborhood.city}`
      : place.name
    : null;

  return (
    <Link
      href={ROUTES.carDetail(car.id)}
      className="card card-hover group relative block no-underline"
    >
      {/* Photo */}
      <div className="relative aspect-[16/11] overflow-hidden bg-sand">
        {coverPhoto ? (
          <Image
            src={coverPhoto.url}
            alt={`${car.make} ${car.model}`}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 25vw"
            className="car-card-img object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-sand">
            <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden>
              <rect width="64" height="64" rx="12" fill="var(--color-surface-2)" />
              <path d="M14 38l6-14h24l6 14" stroke="var(--color-border)" strokeWidth="2" strokeLinecap="round" />
              <rect x="12" y="36" width="40" height="12" rx="4" fill="none" stroke="var(--color-border)" strokeWidth="2" />
              <circle cx="20" cy="48" r="4" fill="var(--color-border)" />
              <circle cx="44" cy="48" r="4" fill="var(--color-border)" />
            </svg>
          </div>
        )}

        {car.pricing?.driverEnabled && (
          <span className="absolute left-3 top-3 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-ink shadow-sm">
            {t("withDriver")}
          </span>
        )}
        {car.isFeatured && (
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-ink">
            <Star size={11} fill="currentColor" aria-hidden /> {t("featured")}
          </span>
        )}
        <OwnerTierBadge
          tier={car.owner.tier}
          labels={{ top: tTier("top"), rising: tTier("rising") }}
          className="absolute right-3 top-3"
        />
      </div>

      <div className="flex flex-col gap-2.5 px-4 pb-4 pt-3.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-sans text-base font-bold leading-6 text-ink">
            {car.make} {car.model} · {car.year}
          </h3>
          {avgRating !== null && (
            <span className="flex shrink-0 items-center gap-1 pt-0.5 text-sm font-semibold text-ink">
              <Star size={14} fill="var(--color-accent)" color="var(--color-accent)" aria-hidden />
              {avgRating.toFixed(1)}
              <span className="font-normal text-ink-soft">({car.reviews.length})</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <SpecChip icon={<Users size={14} />} label={t("seats", { count: car.seatingCapacity })} />
          <SpecChip icon={<Cog size={14} />} label={label("transmission", car.transmission)} />
          <SpecChip
            icon={car.fuelType === "ELECTRIC" ? <Zap size={14} /> : <Fuel size={14} />}
            label={label("fuelType", car.fuelType)}
          />
        </div>

        {placeLabel && <SpecChip icon={<MapPin size={14} />} label={placeLabel} />}

        <div className="mt-1 border-t border-sand-dark pt-3">
          {startingPrice !== null ? (
            <p className="text-ink">
              <span className="text-lg font-bold">{formatMoney(startingPrice)}</span>
              <span className="ml-1 text-sm text-ink-soft">{t("perDay")}</span>
            </p>
          ) : (
            <span className="text-sm text-ink-soft">{t("contactForPricing")}</span>
          )}
        </div>
      </div>
    </Link>
  );
}

// --------------------------------------------------------------------------
// SPEC CHIP — small icon + label used inside the card
// --------------------------------------------------------------------------

function SpecChip({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-1.5 text-[13px] leading-5 text-ink-soft">
      {icon}
      <span>{label}</span>
    </div>
  );
}

// --------------------------------------------------------------------------
// CAR CARD GRID
// --------------------------------------------------------------------------

export default async function CarCardGrid({
  cars,
  locale,
  columns = 4,
  showSkeleton = false,
}: CarCardGridProps) {
  const t = await getTranslations({ locale, namespace: "cars" });
  // Skeleton loading — shows placeholder cards while data loads
  if (showSkeleton) {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
        {Array.from({ length: columns }).map((_, i) => (
          <CarCardSkeleton key={i} />
        ))}
      </div>
    );
  }

  // Empty state — never show blank white space
  if (cars.length === 0) {
    return (
      <div className="empty-state">
        <svg width="80" height="80" viewBox="0 0 80 80" fill="none" className="empty-state-icon">
          <rect width="80" height="80" rx="16" fill="var(--color-surface)" />
          <path d="M20 52l8-18h24l8 18" stroke="var(--color-border)" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="18" y="50" width="44" height="14" rx="5" fill="none" stroke="var(--color-border)" strokeWidth="2.5" />
          <circle cx="28" cy="64" r="5" fill="var(--color-surface-2)" stroke="var(--color-border)" strokeWidth="2" />
          <circle cx="52" cy="64" r="5" fill="var(--color-surface-2)" stroke="var(--color-border)" strokeWidth="2" />
          <path d="M36 28h8M40 24v8" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <h3 className="empty-state-title">{t("noneAvailable")}</h3>
        <p className="empty-state-body">{t("noneAvailableBody")}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-5">
      {cars.map((car) => (
        <CarCard key={car.id} car={car} locale={locale} />
      ))}
    </div>
  );
}

// --------------------------------------------------------------------------
// CAR CARD SKELETON — matches the exact layout of CarCard
// --------------------------------------------------------------------------

function CarCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[1.25rem] border border-sand-dark bg-white">
      {/* Photo skeleton */}
      <div className="skeleton aspect-[16/11] w-full rounded-none" />

      {/* Content skeletons — these mirror CarCard's real layout, so the page
          does not jump when the data arrives. */}
      <div className="px-5 py-4">
        <div className="skeleton mb-2 h-5 w-[70%]" />
        <div className="skeleton mb-4 h-3.5 w-[45%]" />
        <div className="mb-4 flex gap-4">
          <div className="skeleton h-3.5 w-[60px]" />
          <div className="skeleton h-3.5 w-[60px]" />
        </div>
        <div className="flex justify-between border-t border-sand-light pt-3">
          <div className="skeleton h-6 w-[100px]" />
          <div className="skeleton h-5 w-[50px]" />
        </div>
      </div>
    </div>
  );
}
