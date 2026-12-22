// =============================================================================
// ZuriDrive — How it works (/how-it-works)
//
// One page for both sides: a switch between the renter's five steps and the
// owner's, then how the money moves, then where to go when something breaks.
// Every step describes what the product does today; figures that an admin can
// change (the booking fee rate) are not quoted.
// =============================================================================

import { requestWindowHours } from "@/lib/booking/request-expiry";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";
import AudienceSwitch from "@/components/marketing/AudienceSwitch";
import { ROUTES } from "@/lib/routes";
import {
  Search, Send, Camera, Car, KeyRound, UserRound, ClipboardList,
  BellRing, Wallet, Receipt, ShieldCheck, Fuel, CalendarX,
  type LucideIcon,
} from "lucide-react";

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}): Promise<Metadata> {
  const t = await getTranslations({ locale: params.locale, namespace: "nav" });
  return { title: t("howItWorks") };
}

const RENTER_STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: Search, title: "r1Title", body: "r1Body" },
  { icon: Send, title: "r2Title", body: "r2Body" },
  { icon: Camera, title: "r3Title", body: "r3Body" },
  { icon: Car, title: "r4Title", body: "r4Body" },
  { icon: KeyRound, title: "r5Title", body: "r5Body" },
];

const OWNER_STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: UserRound, title: "o1Title", body: "o1Body" },
  { icon: ClipboardList, title: "o2Title", body: "o2Body" },
  { icon: BellRing, title: "o3Title", body: "o3Body" },
  { icon: Camera, title: "o4Title", body: "o4Body" },
  { icon: Wallet, title: "o5Title", body: "o5Body" },
];

const MONEY: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: Receipt, title: "mRentalTitle", body: "mRentalBody" },
  { icon: ShieldCheck, title: "mDepositTitle", body: "mDepositBody" },
  { icon: Fuel, title: "mFuelTitle", body: "mFuelBody" },
  { icon: CalendarX, title: "mCancelTitle", body: "mCancelBody" },
];

export default async function HowItWorksPage({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "howItWorks" });
  // Some steps name the owner's answer window, which the admin sets.
  const hours = await requestWindowHours();

  const steps = (list: typeof RENTER_STEPS) => (
    <ol className="mx-auto flex max-w-[1000px] flex-col gap-3">
      {list.map(({ icon: Icon, title, body }, i) => (
        <li
          key={title}
          className="grid grid-cols-[auto_auto_1fr] items-start gap-4 rounded-[1.25rem] border border-sand-dark bg-white p-5 sm:gap-6 sm:p-6"
        >
          <span className="w-8 pt-1 font-display text-2xl font-bold leading-none text-sand-darker">
            {String(i + 1).padStart(2, "0")}
          </span>
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-wash text-brand">
            <Icon size={18} aria-hidden />
          </span>
          <div>
            <h3 className="text-[17px] font-bold leading-6 text-ink">{t(title)}</h3>
            <p className="mt-1 max-w-[80ch] text-[15px] leading-6 text-ink-soft">{t(body, { hours })}</p>
          </div>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="min-h-screen bg-bone">
      <Navbar />

      <section className="pb-10 pt-[calc(var(--nav-height)_+_3.5rem)]">
        <div className="container text-center">
          <h1 className="font-display text-[clamp(2.25rem,5vw,3.25rem)] font-bold leading-[1.1] tracking-[-0.02em] text-ink">
            {t("title")}
          </h1>
          <p className="mx-auto mt-4 max-w-[60ch] text-[17px] leading-7 text-ink-soft">
            {t("heroSub")}
          </p>
        </div>
      </section>

      <section id="renters" className="pb-16">
        <div id="owners" className="container">
          <AudienceSwitch
            labels={[t("tabRenters"), t("tabOwners")]}
            panels={[
              <div key="r">
                {steps(RENTER_STEPS)}
                <div className="mt-6 text-center">
                  <Link href={ROUTES.cars} className="btn btn-primary">
                    {t("browseCars")}
                  </Link>
                </div>
              </div>,
              <div key="o">
                {steps(OWNER_STEPS)}
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <Link href={ROUTES.signupOwner} className="btn btn-primary">
                    {t("listToday")}
                  </Link>
                  <Link href={ROUTES.becomeAnOwner} className="btn btn-secondary">
                    {t("seePlans")}
                  </Link>
                </div>
              </div>,
            ]}
          />
        </div>
      </section>

      <section id="money" className="pb-16">
        <div className="container">
          <h2 className="mb-6 font-display text-[28px] font-bold tracking-[-0.01em] text-ink">
            {t("moneyTitle")}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {MONEY.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                id={title === "mFuelTitle" ? "fuel" : undefined}
                className="scroll-mt-24 rounded-[1.25rem] border border-sand-dark bg-white p-5"
              >
                <span className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent-ink">
                  <Icon size={18} aria-hidden />
                </span>
                <h3 className="mb-1.5 text-base font-bold text-ink">{t(title)}</h3>
                <p className="text-sm leading-[1.6] text-ink-soft">{t(body, { hours })}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="pb-20">
        <div className="container">
          <div className="flex flex-col gap-6 rounded-[1.5rem] bg-brand-darkest p-8 sm:p-10 md:flex-row md:items-center md:justify-between">
            <div className="max-w-[62ch]">
              <h2 className="font-display text-[28px] font-bold leading-tight text-white">
                {t("wrongTitle")}
              </h2>
              <p className="mt-2 text-[15px] leading-6 text-brand-tint">{t("wrongBody")}</p>
            </div>
            <Link href="/help" className="btn btn-accent shrink-0 self-start md:self-center">
              {t("wrongCta")}
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
