// =============================================================================
// ZuriDrive — Homepage (/)
// Server Component — data fetched server-side, no client waterfalls
//
// Sections, in the built-in order. Below the hero, Admin → Site content can
// reorder or hide them and change their text (lib/site-content.ts):
//   1. Hero: headline, search bar, and a real listed car
//   2. Category chips into /cars
//   3. Featured cars (spotlight cars first)
//   4. Visiting / living in Rwanda
//   5. How renting works, with an owner switch
//   6. Owner pitch with an earnings estimate
//   7. Trust points
//   8. First questions, answered from the help centre's own text
// =============================================================================

import { Fragment } from "react";
import { loadHomeContent, type HomeSection } from "@/lib/site-content";
import { PagePromotions, loadPromotions } from "@/components/promotions/PagePromotions";
import { PromoCards } from "@/components/promotions/PromoCards";
import { getPlatformSettings } from "@/lib/platform-settings";
import { withOwnerScore } from "@/lib/search-order";
import { HOME_ROW_SIZE } from "@/lib/featured";
import { Link } from "@/i18n/navigation";
import { CAR_CARD_INCLUDE } from "@/lib/car-card";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";
import HeroSearch from "@/components/hero-search";
import CarCardGrid from "@/components/car-card-grid";
import HowItWorksTabs from "@/components/home/HowItWorksTabs";
import EarningsEstimate from "@/components/home/EarningsEstimate";
import { prisma } from "@/lib/prisma";
import { getBannerEligibleOwnerIds } from "@/lib/subscriptions/limits";
import { formatMoney } from "@/lib/currency";
import { ROUTES } from "@/lib/routes";
import {
  ShieldCheck, Camera, Receipt, Phone, Star, Check, ArrowRight, Plus,
  Plane, Home as HomeIcon,
} from "lucide-react";

/** Everything a car card needs. Shared by both homepage queries. */


/**
 * The homepage banner slot — SubscriptionPlan.hasHomepageBanner.
 *
 * Only owners whose live plan carries the banner benefit are eligible, and
 * only one car each, so a single large fleet can't fill the whole strip. That
 * matters: a banner every Premium owner shares is worth something, one that
 * one owner monopolises is worth nothing to everyone else.
 */
async function getBannerCars() {
  try {
    const ownerIds = await getBannerEligibleOwnerIds();
    if (ownerIds.length === 0) return [];

    const cars = await prisma.car.findMany({
      where: { status: "LIVE", isActive: true, ownerId: { in: ownerIds } },
      include: CAR_CARD_INCLUDE,
      orderBy: [{ isFeatured: "desc" }, { publishedAt: "desc" }],
    });

    // One per owner, newest first.
    const seen = new Set<string>();
    return cars.filter((car) => {
      if (seen.has(car.ownerId)) return false;
      seen.add(car.ownerId);
      return true;
    }).slice(0, 3);
  } catch {
    return [];
  }
}

/**
 * The Featured row: the first few featured cars in the admin's order, when
 * the row is switched on. Empty otherwise, and the section isn't shown.
 */
async function getFeaturedRowCars() {
  try {
    if (!(await getPlatformSettings()).featuredHomeRow) return [];
    return await prisma.car.findMany({
      where: { status: "LIVE", isActive: true, isFeatured: true },
      include: CAR_CARD_INCLUDE,
      orderBy: { featuredRank: "asc" },
      take: HOME_ROW_SIZE,
    });
  } catch {
    return [];
  }
}

// Fetch featured + recently listed cars for homepage
async function getHomepageCars(excludeIds: string[]) {
  try {
    const cars = await prisma.car.findMany({
      where: {
        status: "LIVE",
        isActive: true,
        // Banner cars already have their own slot above — don't repeat them.
        ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
      },
      include: CAR_CARD_INCLUDE,
      // Featured first; then plan placement (1 = Premium) and newest, or the
      // owner score when that's on (lib/search-order.ts).
      orderBy: withOwnerScore(
        (await getPlatformSettings()).rankBySearchScore,
        [{ isFeatured: "desc" }],
        [{ owner: { searchPriority: "asc" } }, { publishedAt: "desc" }],
      ),
      take: 8,
    });

    return cars;
  } catch {
    return [];
  }
}

/** Pickup neighbourhoods offered in the hero search. */
async function getNeighborhoods() {
  try {
    return await prisma.neighborhood.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  } catch (error) {
    console.error("[home] Could not read neighbourhoods", error);
    return [];
  }
}

/**
 * What cars actually list for, per day.
 *
 * This replaced a hardcoded "Avg. monthly earnings — RWF 450,000". That figure
 * was not derived from anything, and the data contradicts it: no owner has been
 * paid out through the platform yet, so the real average is zero. A range of
 * live asking prices is true by construction, moves on its own as listings
 * change, and still tells an owner what their car might make.
 *
 * Null when there is nothing listed, and the strip is dropped rather than
 * rendering an empty range.
 */
async function getListedPriceRange() {
  try {
    const rows = await prisma.pricingMatrix.findMany({
      where: { car: { status: "LIVE", isActive: true } },
      select: { perDayInCity: true },
    });
    if (rows.length === 0) return null;

    const rates = rows.map((r) => r.perDayInCity).sort((x, y) => x - y);
    return {
      min: rates[0],
      max: rates[rates.length - 1],
      median: rates[Math.floor(rates.length / 2)],
    };
  } catch (error) {
    console.error("[home] Could not read listed price range", error);
    return null;
  }
}

async function getLiveCarCount() {
  try {
    return await prisma.car.count({ where: { status: "LIVE", isActive: true } });
  } catch {
    return null;
  }
}

/** Category chips: each one is a /cars filter that already exists. */
const CHIPS = [
  { key: "chipAll", href: "/cars" },
  { key: "chipEveryday", href: "/cars?category=ECONOMY" },
  { key: "chipSuv", href: "/cars?category=SUV" },
  { key: "chipDriver", href: "/cars?driver=true" },
  { key: "chipVans", href: "/cars?category=VAN" },
  { key: "chipMinibus", href: "/cars?category=MINIBUS" },
  { key: "chipLuxury", href: "/cars?category=LUXURY" },
  { key: "chipLong", href: "/cars?type=week" },
] as const;

export default async function HomePage({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "home" });
  const th = await getTranslations({ locale: params.locale, namespace: "help" });
  // Banner first — the main grid excludes whatever it takes, so no car
  // appears twice on the page.
  const bannerCars = await getBannerCars();
  const featuredCars = (await getFeaturedRowCars()).filter((c) => !bannerCars.some((b) => b.id === c.id));
  const [cars, priceRange, neighborhoods, liveCount] = await Promise.all([
    getHomepageCars([...bannerCars, ...featuredCars].map((c) => c.id)),
    getListedPriceRange(),
    getNeighborhoods(),
    getLiveCarCount(),
  ]);

  // The hero shows a real listed car with its real price, rather than a stock
  // photograph. The first one with a photo, spotlight cars first.
  const heroCar = [...bannerCars, ...cars].find((c) => c.photos.length > 0) ?? null;
  const heroPlace = heroCar?.locations?.[0];
  const heroArea = heroPlace?.neighborhood?.name ?? heroPlace?.name ?? null;

  const promos = await loadPromotions("home", params.locale);
  const content = await loadHomeContent(params.locale);
  // Text the admin changed, else the translation. Keys with {placeholders}
  // are never editable, so they still go through t() with their values.
  const tx = (key: string) => content.text[key] ?? t(key);
  // Help-centre questions, answered in its own words. A key the help centre
  // no longer has is skipped rather than shown as a raw key.
  const faq = content.faq.filter((q) => th.has(q) && th.has(`a${q.slice(1)}`));

  // Sections below the hero, in the order and with the visibility the admin
  // chose in Site content. Each one spaces itself, so any order lines up.
  const blocks: Record<HomeSection, React.ReactNode> = {
    cars: (
      <>
        <section className="py-10 lg:py-14">
          <div className="container">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-[28px] font-bold leading-9 text-ink sm:text-[32px]">{tx("carsHeading")}</h2>
                <p className="mt-1 max-w-[70ch] text-base text-ink-soft">{tx("carsSub")}</p>
              </div>
              <Link
                href={ROUTES.cars}
                className="flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-brand no-underline hover:underline"
              >
                {liveCount ? t("seeAllCount", { count: liveCount }) : t("viewAllCars")}
                <ArrowRight size={15} aria-hidden />
              </Link>
            </div>

            {/* Spotlight: paid placement, labelled as such. */}
            {bannerCars.length > 0 && (
              <div className="mb-8">
                <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.06em] text-ink-soft">
                  <Star size={13} className="text-accent" fill="currentColor" aria-hidden /> {tx("spotlight")}
                </p>
                <CarCardGrid cars={bannerCars} locale={params.locale} />
              </div>
            )}

            {/* Featured: picked by ZuriDrive, or included in the owner's plan. */}
            {featuredCars.length > 0 && (
              <div className="mb-8">
                <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.06em] text-ink-soft">
                  <Star size={13} className="text-accent" fill="currentColor" aria-hidden /> {tx("featuredRow")}
                </p>
                <CarCardGrid cars={featuredCars} locale={params.locale} />
              </div>
            )}

            <CarCardGrid cars={cars} locale={params.locale} />
          </div>
        </section>
        {promos.cards.length > 0 && (
          <section className="pb-10 lg:pb-14">
            <div className="container">
              <PromoCards cards={promos.cards} locale={params.locale} />
            </div>
          </section>
        )}
      </>
    ),
    audiences: (
        <section className="py-8 lg:py-10">
          <div className="container grid gap-5 lg:grid-cols-2">
            {([
              { key: "visit", eyebrow: "visitEyebrow", title: "visitTitle", icon: Plane, photo: "/images/photos/prado-musanze.jpg", items: ["visit1", "visit2", "visit3"], cta: "visitCta" },
              { key: "live", eyebrow: "liveEyebrow", title: "liveTitle", icon: HomeIcon, photo: "/images/photos/hiace-hotel.jpg", items: ["live1", "live2", "live3"], cta: "liveCta" },
            ] as const).map(({ key, eyebrow, title, icon: Icon, photo, items, cta }) => (
              <div key={key} className="grid overflow-hidden rounded-[1.25rem] border border-sand-dark bg-white sm:grid-cols-[0.8fr_1.2fr]">
                <div className="relative min-h-[180px] bg-sand">
                  <Image src={photo} alt="" fill sizes="(max-width: 640px) 100vw, 20vw" className="object-cover" />
                </div>
                <div className="flex flex-col p-6">
                <p className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.06em] text-brand">
                  <Icon size={14} aria-hidden /> {tx(eyebrow)}
                </p>
                <h3 className="mb-4 text-xl font-bold leading-7 text-ink">{tx(title)}</h3>
                <ul className="mb-6 flex flex-col gap-2.5">
                  {items.map((k) => (
                    <li key={k} className="flex items-start gap-2 text-[15px] leading-6 text-ink">
                      <Check size={17} className="mt-0.5 shrink-0 text-brand" aria-hidden /> {tx(k)}
                    </li>
                  ))}
                </ul>
                <Link href={ROUTES.cars} className="btn btn-secondary btn-sm mt-auto self-start">
                  {tx(cta)}
                </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
    ),
    how: (
        <section className="my-6 border-y border-sand-dark bg-white py-14 lg:my-10 lg:py-20">
          <div className="container">
            <HowItWorksTabs text={content.text} />
            <div className="mt-8">
              <Link href={ROUTES.howItWorks} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand no-underline hover:underline">
                {tx("fullGuide")} <ArrowRight size={15} aria-hidden />
              </Link>
            </div>
          </div>
        </section>
    ),
    owner: (
        <section className="py-8 lg:py-10">
          <div className="container">
            <div className="grid items-center gap-10 rounded-[1.75rem] bg-brand-darkest p-7 sm:p-10 lg:grid-cols-[1.3fr_1fr] lg:p-14">
              <div>
                <p className="mb-4 text-xs font-bold uppercase tracking-[0.06em] text-accent">{tx("forCarOwners")}</p>
                <h2 className="mb-5 max-w-[18ch] text-[clamp(2rem,3.5vw,2.75rem)] font-bold leading-[1.1] text-white">
                  {tx("ownerTitle")}
                </h2>
                <p className="mb-8 max-w-[52ch] text-base leading-7 text-brand-tint">{tx("ownerPitch")}</p>
                <div className="flex flex-wrap gap-3">
                  <Link href={ROUTES.becomeAnOwner} className="btn btn-accent btn-lg">
                    {tx("startEarning")}
                  </Link>
                  <Link href={ROUTES.howItWorks} className="btn btn-ghost btn-lg">
                    {tx("learnMore")}
                  </Link>
                </div>
              </div>
              <EarningsEstimate typicalRate={priceRange?.median ?? 40000} />
            </div>
          </div>
        </section>
    ),
    trust: (
        <section className="py-8 lg:py-10">
          <div className="container">
            <h2 className="mb-8 text-[28px] font-bold leading-9 text-ink sm:text-[32px]">{tx("trustTitle")}</h2>
            <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {([
                { title: "trust1Title", body: "trust1Body", icon: ShieldCheck },
                { title: "trust2Title", body: "trust2Body", icon: Camera },
                { title: "trust3Title", body: "trust3Body", icon: Receipt },
                { title: "trust4Title", body: "trust4Body", icon: Phone },
              ] as const).map(({ title, body, icon: Icon }) => (
                <div key={title}>
                  <span className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-sand-dark bg-white text-brand">
                    <Icon size={18} aria-hidden />
                  </span>
                  <h3 className="mb-1.5 text-base font-bold text-ink">{tx(title)}</h3>
                  <p className="text-sm leading-5 text-ink-soft">{tx(body)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
    ),
    faq: (
        <section className="py-8 lg:py-10">
          <div className="container grid gap-8 lg:grid-cols-[1fr_2fr] lg:gap-14">
            <div>
              <h2 className="mb-3 text-[28px] font-bold leading-9 text-ink sm:text-[32px]">{tx("faqTitle")}</h2>
              <p className="mb-4 text-base text-ink-soft">{tx("faqSub")}</p>
              <Link href="/help" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand no-underline hover:underline">
                {tx("faqMore")} <ArrowRight size={15} aria-hidden />
              </Link>
            </div>
            <div className="divide-y divide-sand-dark border-y border-sand-dark">
              {faq.map((q) => (
                <details key={q} className="group py-1">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-base font-semibold text-ink [&::-webkit-details-marker]:hidden">
                    {th(q)}
                    <Plus size={18} className="shrink-0 text-ink-soft transition-transform group-open:rotate-45" aria-hidden />
                  </summary>
                  <p className="pb-5 pr-8 text-[15px] leading-6 text-ink-soft">
                    {th.rich(`a${q.slice(1)}`, { b: (c) => <strong className="text-ink">{c}</strong> })}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
    ),
  };

  return (
    <div className="min-h-screen bg-bone">
      <Navbar />

      {/* 1. HERO */}
      <section className="pb-10 pt-[calc(var(--nav-height)+2.5rem)] lg:pb-14 lg:pt-[calc(var(--nav-height)+3.5rem)]">
        <PagePromotions banner={promos.banner} popup={promos.popup} className="container mb-8" />
        <div className="container grid items-center gap-10 lg:grid-cols-[1.2fr_1fr] lg:gap-12">
          <div>
            <span className="mb-5 inline-flex items-center gap-2 rounded-full bg-brand-wash px-3 py-1.5 text-xs font-semibold text-brand">
              <ShieldCheck size={14} aria-hidden /> {tx("heroBadge")}
            </span>
            <h1 className="mb-5 max-w-[13ch] text-[clamp(2.5rem,5vw,4rem)] font-bold leading-[1.05] tracking-[-0.03em] text-ink">
              {tx("heroTitle")}
            </h1>
            <p className="mb-7 max-w-[46ch] text-lg leading-7 text-ink-soft">{tx("heroBody")}</p>

            <HeroSearch neighborhoods={neighborhoods} />

            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-soft">
              {(["heroTick1", "heroTick2", "heroTick3"] as const).map((k) => (
                <li key={k} className="flex items-center gap-1.5">
                  <Check size={15} className="text-brand" aria-hidden /> {tx(k)}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative aspect-[5/4] overflow-hidden rounded-[1.75rem] bg-brand">
            {heroCar ? (
              <>
                <Image
                  src={heroCar.photos[0].url}
                  alt={`${heroCar.make} ${heroCar.model}`}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
                />
                <Link
                  href={ROUTES.carDetail(heroCar.id)}
                  className="absolute bottom-5 left-5 right-5 flex items-center justify-between gap-4 rounded-2xl bg-white px-4 py-3 shadow-[var(--shadow-lg)] no-underline sm:right-auto sm:min-w-[320px]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink">
                      {heroCar.make} {heroCar.model}
                      {heroArea ? ` · ${heroArea}` : ""}
                    </p>
                    {heroCar.owner.user.name && (
                      <p className="truncate text-xs text-ink-soft">
                        {t("hostedBy", { name: heroCar.owner.user.name.split(" ")[0] })}
                      </p>
                    )}
                  </div>
                  {heroCar.pricing && (
                    <div className="shrink-0 text-right">
                      <p className="text-base font-bold text-ink">{formatMoney(heroCar.pricing.perDayInCity)}</p>
                      <p className="text-xs text-ink-soft">{tx("perDayShort")}</p>
                    </div>
                  )}
                </Link>
              </>
            ) : (
              <Image
                src="/images/photos/rav4-hills.jpg"
                alt=""
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
            )}
          </div>
        </div>
      </section>

      {/* 2. CATEGORY CHIPS */}
      <div className="container">
        <nav aria-label={tx("browseByType")} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
          {CHIPS.map((c, i) => (
            <Link
              key={c.key}
              href={c.href}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold no-underline transition-colors ${
                i === 0
                  ? "border-ink bg-ink text-white"
                  : "border-sand-dark bg-white text-ink hover:border-sand-darker"
              }`}
            >
              {t(c.key)}
            </Link>
          ))}
        </nav>
      </div>

      {content.sections.map((id) => (
        <Fragment key={id}>{blocks[id]}</Fragment>
      ))}
      <div className="pb-8 lg:pb-12" />

      <Footer />
    </div>
  );
}
