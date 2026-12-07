/**
 * /admin/promotions/codes — promo codes and the monthly limit on what they
 * take off booking fees. Super Admin only: codes are money. See lib/promo.ts.
 */

import { getTranslations } from "next-intl/server";
import { requireSuperAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { TIME_ZONE } from "@/lib/booking/weekdays";
import { formatMoney } from "@/lib/currency";
import { getPlatformSettings } from "@/lib/platform-settings";
import { promoSpentThisMonth } from "@/lib/promo";
import { PageHeader, SubNav } from "@/components/admin/ui";
import PromoCodesManager, { type PromoCodeRow } from "@/components/admin/PromoCodesManager";
import type { PromotionStatus } from "@/components/admin/PromotionsManager";

export async function generateMetadata({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  return { title: `${t("prTabCodes")} — ZuriDrive Admin` };
}

export default async function PromoCodesPage({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  const tDays = await getTranslations({ locale: params.locale, namespace: "days" });
  await requireSuperAdmin();

  const months = [
    tDays("january"), tDays("february"), tDays("march"), tDays("april"), tDays("may"), tDays("june"),
    tDays("july"), tDays("august"), tDays("september"), tDays("october"), tDays("november"), tDays("december"),
  ];
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(d);
  const dayLabel = (key: string) => {
    const [y, m, dd] = key.split("-").map(Number);
    return `${dd} ${months[m - 1]} ${y}`;
  };

  const now = new Date();
  const [codes, given, settings, spent, countries] = await Promise.all([
    prisma.promoCode.findMany({
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
      take: 300,
      include: { _count: { select: { redemptions: true } } },
    }),
    prisma.promoRedemption.groupBy({ by: ["promoCodeId"], where: { reversedAt: null }, _sum: { amount: true } }),
    getPlatformSettings(),
    promoSpentThisMonth(prisma, now),
    prisma.country.findMany({ select: { currency: true }, orderBy: { isActive: "desc" } }),
  ]);
  const givenBy = new Map(given.map((g) => [g.promoCodeId, g._sum.amount ?? 0]));
  const currencies = Array.from(new Set(["RWF", ...countries.map((c) => c.currency)]));

  const rows: PromoCodeRow[] = codes.map((c) => {
    const status: PromotionStatus = !c.isActive
      ? "off"
      : c.endsAt && c.endsAt <= now
        ? "ended"
        : c.startsAt > now
          ? "scheduled"
          : "live";
    const startDay = dayKey(c.startsAt);
    const endDay = c.endsAt ? dayKey(c.endsAt) : null;
    return {
      id: c.id,
      code: c.code,
      description: c.description,
      discountType: c.discountType,
      discountValue: c.discountValue,
      maxDiscount: c.maxDiscount,
      currency: c.currency,
      maxUses: c.maxUses,
      usedCount: c.usedCount,
      perUserLimit: c.perUserLimit,
      firstBookingOnly: c.firstBookingOnly,
      startDay,
      endDay,
      isActive: c.isActive,
      status,
      given: formatMoney(givenBy.get(c.id) ?? 0, c.currency),
      discountLabel:
        c.discountType === "FIXED"
          ? t("pcDiscFixed", { amount: formatMoney(c.discountValue, c.currency) })
          : c.maxDiscount != null
            ? t("pcDiscPercentMax", { value: c.discountValue, max: formatMoney(c.maxDiscount, c.currency) })
            : t("pcDiscPercent", { value: c.discountValue }),
      datesLabel: endDay ? `${dayLabel(startDay)} – ${dayLabel(endDay)}` : t("prFrom", { date: dayLabel(startDay) }),
      locked: c._count.redemptions > 0,
    };
  });

  return (
    <div className="space-y-5">
      <PageHeader title={t("promotions")} subtitle={t("promotionsSub")} />
      <SubNav
        active="/admin/promotions/codes"
        items={[
          { label: t("prTabPromotions"), href: "/admin/promotions" },
          { label: t("prTabCodes"), href: "/admin/promotions/codes", count: rows.filter((r) => r.status === "live").length },
          { label: t("prTabReferrals"), href: "/admin/promotions/referrals" },
        ]}
      />
      <PromoCodesManager
        rows={rows}
        currencies={currencies}
        cap={settings.promoMonthlyCap}
        spentLabel={formatMoney(spent)}
        capLabel={settings.promoMonthlyCap != null ? formatMoney(settings.promoMonthlyCap) : null}
      />
    </div>
  );
}
