/**
 * /become-an-owner — the pitch to prospective car owners.
 *
 * Rewritten because almost every factual claim on the previous version was
 * wrong, and two of them were dangerous:
 *
 *  • THE PLANS WERE INVENTED. It advertised "Starter (free, 1 car)",
 *    "Professional (15,000, 3 cars)" and "Enterprise (50,000, 10 cars)". The
 *    real plans are Basic, Pro and Premium at different prices with different
 *    listing counts. Someone signing up for what they read here would have got
 *    something else. The plans are now read from the database, so this page
 *    cannot drift from what owners are actually charged.
 *
 *  • IT PROMISED INSURANCE. "Protected & Insured — full coverage" directly
 *    contradicts /terms, which says ZuriDrive "is not a substitute for
 *    insurance" and requires the OWNER to insure their own vehicle. Marketing
 *    that contradicts your legal terms is a liability, so it is gone.
 *
 *  • It also advertised per-plan commission discounts ("reduced commission
 *    12%") at a time when SubscriptionPlan had no commission field, so the
 *    claim was unimplementable rather than merely inaccurate. The field now
 *    exists and each card states its own rate, read from the plan.
 *
 * Also dropped: "join thousands of car owners", which is not true.
 */

import { requestWindowHours } from "@/lib/booking/request-expiry";
import { PagePromotions, loadPromotions } from "@/components/promotions/PagePromotions";
import type { Metadata } from "next";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/currency";
import { getPlatformSettings } from "@/lib/platform-settings";
import {
  Wallet,
  LayoutDashboard,
  CalendarClock,
  ShieldCheck,
  Star,
  BadgeCheck,
  Check,
} from "lucide-react";

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}): Promise<Metadata> {
  const t = await getTranslations({ locale: params.locale, namespace: "listYourCar" });
  return { title: t("metaTitle"), description: t("metaDescription") };
}

// Keys, not text — module scope has no translator.
const BENEFITS = [
  {
    icon: Wallet,
    titleKey: "b1Title",
    descKey: "b1Desc",
  },
  {
    icon: CalendarClock,
    titleKey: "b2Title",
    descKey: "b2Desc",
  },
  {
    icon: ShieldCheck,
    titleKey: "b3Title",
    descKey: "b3Desc",
  },
  {
    icon: LayoutDashboard,
    titleKey: "b4Title",
    descKey: "b4Desc",
  },
  {
    icon: Star,
    titleKey: "b5Title",
    descKey: "b5Desc",
  },
  {
    icon: BadgeCheck,
    titleKey: "b6Title",
    descKey: "b6Desc",
  },
];

export default async function BecomeAnOwnerPage({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({
    locale: params.locale,
    namespace: "listYourCar",
  });
  // Step 4 names the owner's answer window, which the admin sets.
  const hours = await requestWindowHours();
  const [plans, settings] = await Promise.all([
    prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { priceMonthly: "asc" },
    }),
    getPlatformSettings(),
  ]);

  const check = <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />;

  const promos = await loadPromotions("owners", params.locale);

  return (
    <div className="min-h-screen bg-bone">
      <Navbar />

      {/* Hero */}
      <section className="bg-brand-darkest pb-16 pt-[calc(var(--nav-height)_+_3.5rem)]">
        <PagePromotions banner={promos.banner} popup={promos.popup} className="container mb-8" />
        <div className="container grid items-center gap-10 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <p className="mb-4 text-xs font-bold uppercase tracking-[0.06em] text-accent">
              {t("eyebrow")}
            </p>
            <h1 className="font-display text-[clamp(2.4rem,5vw,3.5rem)] font-bold leading-[1.05] tracking-[-0.02em] text-white">
              {t("heroTitle")}
            </h1>
            <p className="mt-5 max-w-[52ch] text-[17px] leading-7 text-brand-tint">{t("heroSub")}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup/owner" className="btn btn-accent">
                {t("ctaList")}
              </Link>
              <Link href="/how-it-works#owners" className="btn bg-white text-ink hover:bg-bone">
                {t("ctaHowItWorks")}
              </Link>
            </div>
          </div>
          <div className="relative aspect-[4/3] overflow-hidden rounded-[1.5rem]">
            <Image
              src="/images/photos/prado-musanze.jpg"
              alt=""
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 45vw"
              className="object-cover"
            />
          </div>
        </div>
      </section>

      {/* Benefits */}
      <section className="border-b border-sand-dark py-14">
        <div className="container grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {BENEFITS.map((b) => {
            const Icon = b.icon;
            return (
              <div key={b.titleKey}>
                <Icon className="mb-3 h-5 w-5 text-brand" aria-hidden />
                <h3 className="mb-1 text-base font-bold text-ink">{t(b.titleKey)}</h3>
                <p className="text-sm leading-[1.6] text-ink-soft">{t(b.descKey)}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Steps */}
      <section className="py-14">
        <div className="container">
          <h2 className="mb-6 font-display text-[28px] font-bold text-ink">{t("stepsTitle")}</h2>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(["s1", "s2", "s3", "s4"] as const).map((k, i) => (
              <li key={k} className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
                <span className="mb-3 flex h-7 w-7 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                  {i + 1}
                </span>
                <h3 className="mb-1 text-[15px] font-bold text-ink">{t(`${k}Title`)}</h3>
                <p className="text-sm leading-[1.6] text-ink-soft">{t(`${k}Body`, { hours })}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Plans — straight from the database */}
      <section id="plans" className="container scroll-mt-24 pb-20">
        <h2 className="font-display text-[28px] font-bold text-ink">{t("choosePlan")}</h2>
        <p className="mt-1 max-w-[70ch] text-[15px] text-ink-soft">{t("planNote")}</p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* The free tier is not a plan row. It is what an owner gets with no
              subscription at all, enforced by freeTierMaxListings in
              lib/subscriptions/limits.ts, so it is rendered from that setting
              rather than from a database row that could drift away from the
              limit actually applied. */}
          <div className="flex flex-col rounded-[1.25rem] border border-sand-dark bg-white p-6">
            <h3 className="text-lg font-bold text-ink">{t("freePlanName")}</h3>
            <p className="mt-2 text-[28px] font-bold leading-8 text-ink">{formatMoney(0)}</p>
            <ul className="mt-5 flex-1 space-y-2.5 text-sm text-ink-soft">
              <li className="flex gap-2">
                {check}
                {t("upToListings", { count: settings.freeTierMaxListings })}
              </li>
              <li className="flex gap-2">
                {check}
                {t("standardPlacement")}
              </li>
              <li className="flex gap-2">
                {check}
                {t("noMonthlyFee")}
              </li>
              <li className="flex gap-2">
                {check}
                {t("commissionLine", { rate: settings.commissionRatePercent })}
              </li>
            </ul>
            <Link href="/signup/owner" className="btn btn-secondary mt-6 w-full">
              {t("startFree")}
            </Link>
          </div>

          {plans.map((plan) => {
            const highlight = plan.tier === "PRO";
            return (
              <div
                key={plan.id}
                className={`flex flex-col rounded-[1.25rem] border p-6 ${
                  highlight ? "border-2 border-brand bg-brand-wash" : "border-sand-dark bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-bold text-ink">{plan.name}</h3>
                  {highlight && (
                    <span className="rounded-full bg-brand px-2.5 py-1 text-[11px] font-bold text-white">
                      {t("mostPopular")}
                    </span>
                  )}
                </div>

                <p className="mt-2 text-[28px] font-bold leading-8 text-ink">
                  {formatMoney(plan.priceMonthly)}
                  <span className="text-sm font-normal text-ink-soft"> {t("perMonth")}</span>
                </p>

                <ul className="mt-5 flex-1 space-y-2.5 text-sm text-ink-soft">
                  <li className="flex gap-2">
                    {check}
                    {plan.maxListings === null
                      ? t("unlimitedListings")
                      : t("upToListings", { count: plan.maxListings })}
                  </li>
                  <li className="flex gap-2">
                    {check}
                    {t("commissionLine", {
                      rate:
                        plan.commissionRatePercent ??
                        settings.commissionRatePercent,
                    })}
                  </li>
                  <li className="flex gap-2">
                    {check}
                    {plan.analyticsLevel === "FULL"
                      ? t("analyticsFull")
                      : plan.analyticsLevel === "ADVANCED"
                        ? t("analyticsAdvanced")
                        : t("analyticsBasic")}
                  </li>
                  {plan.isFeatured && (
                    <li className="flex gap-2">
                      {check}
                      {plan.featuredPriority === 1
                        ? t("topPlacement")
                        : t("featuredInSearch")}
                    </li>
                  )}
                  {plan.hasVerifiedBadge && (
                    <li className="flex gap-2">
                      {check}
                      {t("verifiedBadge")}
                    </li>
                  )}
                  {plan.hasHomepageBanner && (
                    <li className="flex gap-2">
                      {check}
                      {t("homepageBanner")}
                    </li>
                  )}
                  {plan.hasPrioritySupport && (
                    <li className="flex gap-2">
                      {check}
                      {t("prioritySupport")}
                    </li>
                  )}
                </ul>

                {/* This used to be a <button> with no handler at all — three
                    dead buttons on the one page a prospective owner lands on. */}
                <Link
                  href={`/signup/owner?plan=${plan.tier}`}
                  className={`btn mt-6 w-full ${highlight ? "btn-primary" : "btn-secondary"}`}
                >
                  {t("getStarted")}
                </Link>
              </div>
            );
          })}
        </div>

        {/* The top plan has a ceiling now, so anyone above it needs somewhere
            to go rather than silently finding themselves capped. */}
        <p className="mt-8 text-sm text-ink-soft">
          <Link href="/contact" className="font-semibold text-brand underline">
            {t("needMore")}
          </Link>
        </p>

        <p className="mt-3 max-w-[80ch] text-xs text-ink-soft">
          {t("insuranceNotePre")}{" "}
          <Link href="/terms" className="underline hover:text-ink">
            {t("termsLink")}
          </Link>{" "}
          {t("insuranceNotePost")}
        </p>
      </section>

      <Footer />
    </div>
  );
}
