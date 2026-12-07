/**
 * /admin/promotions/referrals — referral settings and every referral, with a
 * way to stop one. Super Admin only: referrals give credit and free plan
 * months. See lib/referrals.ts.
 */

import { getTranslations } from "next-intl/server";
import { requireSuperAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/currency";
import { formatDate } from "@/lib/dates";
import { formatPhone } from "@/lib/phone";
import { getPlatformSettings } from "@/lib/platform-settings";
import { kigaliMonthStart, promoSpentThisMonth } from "@/lib/promo";
import { PageHeader, StatCard, SubNav } from "@/components/admin/ui";
import ReferralsManager, { type ReferralRow } from "@/components/admin/ReferralsManager";

export async function generateMetadata({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  return { title: `${t("prTabReferrals")} — ZuriDrive Admin` };
}

export default async function ReferralsAdminPage({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  await requireSuperAdmin();

  const now = new Date();
  const [settings, referrals, monthCredit, spent, waiting] = await Promise.all([
    getPlatformSettings(),
    prisma.referral.findMany({
      orderBy: { createdAt: "desc" },
      take: 300,
      include: {
        referrer: { select: { name: true, phone: true } },
        referee: { select: { name: true, phone: true } },
        rewardCredit: { select: { amount: true } },
      },
    }),
    prisma.renterCredit.aggregate({
      _sum: { amount: true },
      where: { reason: { in: ["REFERRAL_WELCOME", "REFERRAL_REWARD"] }, createdAt: { gte: kigaliMonthStart(now) } },
    }),
    promoSpentThisMonth(prisma, now),
    prisma.referral.count({ where: { status: "PENDING" } }),
  ]);

  const rows: ReferralRow[] = referrals.map((r) => ({
    id: r.id,
    referrer: r.referrer.name ?? "—",
    referrerPhone: formatPhone(r.referrer.phone),
    friend: r.referee.name ?? "—",
    friendPhone: formatPhone(r.referee.phone),
    kind: r.kind,
    status: r.status,
    joined: formatDate(r.createdAt, params.locale),
    detail:
      r.status === "REWARDED"
        ? r.rewardMonths
          ? t("rfDetailMonths", { count: r.rewardMonths })
          : t("rfDetailCredit", { amount: formatMoney(r.rewardCredit?.amount ?? 0) })
        : r.status === "PENDING"
          ? t("rfDetailWaiting", { date: formatDate(r.expiresAt, params.locale) })
          : "—",
    blockedReason: r.blockedReason,
  }));

  return (
    <div className="space-y-5">
      <PageHeader title={t("promotions")} subtitle={t("promotionsSub")} />
      <SubNav
        active="/admin/promotions/referrals"
        items={[
          { label: t("prTabPromotions"), href: "/admin/promotions" },
          { label: t("prTabCodes"), href: "/admin/promotions/codes" },
          { label: t("prTabReferrals"), href: "/admin/promotions/referrals", count: waiting },
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={t("rfStatMonth")} value={formatMoney(monthCredit._sum.amount ?? 0)} />
        <StatCard
          label={t("rfStatShared")}
          value={
            settings.promoMonthlyCap != null
              ? t("rfOf", { spent: formatMoney(spent), cap: formatMoney(settings.promoMonthlyCap) })
              : formatMoney(spent)
          }
          hint={settings.promoMonthlyCap == null ? t("rfNoCap") : undefined}
        />
        <StatCard label={t("rfStatWaiting")} value={String(waiting)} />
      </div>
      <ReferralsManager
        rows={rows}
        settings={{
          referralsEnabled: settings.referralsEnabled,
          referralWelcomeAmount: settings.referralWelcomeAmount,
          referralRewardAmount: settings.referralRewardAmount,
          referralOwnerFreeMonths: settings.referralOwnerFreeMonths,
          referralQualifyDays: settings.referralQualifyDays,
          referralMaxPerMonth: settings.referralMaxPerMonth,
          referralCreditExpiryDays: settings.referralCreditExpiryDays,
        }}
      />
    </div>
  );
}
