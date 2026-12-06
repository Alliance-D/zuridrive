// =============================================================================
// ZuriDrive — Help Centre (/help)
//
// Every answer here describes real, implemented behaviour. Where a figure is
// configurable (commission, cancellation window and fee, photo retention,
// response targets) it is quoted as "currently", so a settings change makes
// this stale rather than false — but it should still be updated.
// =============================================================================

import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";
import HelpCentre, { type HelpSection } from "@/components/marketing/HelpCentre";
import { ROUTES } from "@/lib/routes";
import {
  ShieldCheck, CalendarX, Camera, Wallet, KeyRound, Mail, MessageCircle,
  type LucideIcon,
} from "lucide-react";

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}): Promise<Metadata> {
  const t = await getTranslations({ locale: params.locale, namespace: "help" });
  return { title: t("metaTitle"), description: t("metaDescription") };
}

/** Which questions sit under which topic. */
const SECTIONS: { id: string; title: string; body: string; icon: LucideIcon; qs: number[] }[] = [
  { id: "deposits", title: "depositsTitle", body: "depositsBody", icon: ShieldCheck, qs: [1, 2, 3, 4] },
  { id: "cancellations", title: "cancellationsTitle", body: "cancellationsBody", icon: CalendarX, qs: [5, 6, 7, 8] },
  { id: "photos", title: "photosTitle", body: "photosBody", icon: Camera, qs: [9, 10] },
  { id: "payments", title: "paymentsTitle", body: "paymentsBody", icon: Wallet, qs: [11, 12, 13] },
  { id: "owners", title: "ownersTitle", body: "ownersBody", icon: KeyRound, qs: [14, 15, 16, 17, 18] },
];

/** Answers that carry <b> tags. */
const RICH = new Set([1, 5, 16]);

const plain = (s: string) => s.replace(/<\/?b>/g, "");

export default async function HelpPage({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "help" });
  const b = (chunks: React.ReactNode) => <strong>{chunks}</strong>;

  function answer(n: number): { a: React.ReactNode; text: string } {
    if (n === 12) {
      return {
        a: (
          <>
            {t("a12pre")}{" "}
            <a href="mailto:dushimealliance3@gmail.com">dushimealliance3@gmail.com</a>{" "}
            {t("a12post")}
          </>
        ),
        text: `${t("a12pre")} ${t("a12post")}`,
      };
    }
    const key = `a${n}`;
    return RICH.has(n)
      ? { a: t.rich(key, { b }), text: plain(t.raw(key) as string) }
      : { a: t(key), text: t(key) };
  }

  const sections: HelpSection[] = SECTIONS.map((s) => ({
    id: s.id,
    title: t(s.title),
    items: s.qs.map((n) => ({ q: t(`q${n}`), ...answer(n) })),
  }));

  const topics = (
    <section className="pt-12">
      <div className="container max-w-[960px]">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SECTIONS.map(({ id, title, body, icon: Icon }) => (
            <a
              key={id}
              href={`#${id}`}
              className="flex items-start gap-3 rounded-[1.25rem] border border-sand-dark bg-white p-4 no-underline transition-colors hover:border-brand"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-wash text-brand">
                <Icon size={18} aria-hidden />
              </span>
              <span>
                <span className="block text-[15px] font-bold text-ink">{t(title)}</span>
                <span className="block text-[13px] leading-5 text-ink-soft">{t(body)}</span>
              </span>
            </a>
          ))}
          <Link
            href="/contact"
            className="flex items-start gap-3 rounded-[1.25rem] border border-sand-dark bg-white p-4 no-underline transition-colors hover:border-brand"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-wash text-brand">
              <Mail size={18} aria-hidden />
            </span>
            <span>
              <span className="block text-[15px] font-bold text-ink">{t("contactTitle")}</span>
              <span className="block text-[13px] leading-5 text-ink-soft">{t("contactBody")}</span>
            </span>
          </Link>
        </div>
      </div>
    </section>
  );

  return (
    <div className="min-h-screen bg-bone">
      <Navbar />

      <HelpCentre
        title={t("title")}
        placeholder={t("searchPlaceholder")}
        noResults={t("noResults")}
        sections={sections}
        between={topics}
      />

      <section className="pb-20">
        <div className="container max-w-[960px]">
          <div className="flex flex-col gap-5 rounded-[1.25rem] border border-sand-dark bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent-ink">
                <MessageCircle size={20} aria-hidden />
              </span>
              <div className="text-[15px] leading-6 text-ink-soft [&_a]:font-semibold [&_a]:text-brand">
                <p className="font-bold text-ink">{t("stuckTitle")}</p>
                <p>
                  {t("stuckPre")}{" "}
                  <Link href="/owner/support">{t("supportDesk")}</Link>
                  {t("stuckMid")} <Link href="/contact">{t("contactPage")}</Link>.{" "}
                  {t("stuckPost")}
                </p>
                <p className="mt-1">
                  {t("howItWorksPre")}{" "}
                  <Link href={ROUTES.howItWorks}>{t("howItWorksLink")}</Link>{" "}
                  {t("howItWorksPost")}
                </p>
              </div>
            </div>
            <Link href="/contact" className="btn btn-primary shrink-0 self-start sm:self-center">
              {t("contactCta")}
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
