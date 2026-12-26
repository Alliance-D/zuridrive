/**
 * /admin/promotions — ZuriDrive's own banners, home cards and popups.
 * Communications or Super Admin. Promo codes are on the next tab, for Super
 * Admin only. See lib/promotions.ts.
 */

import { getTranslations } from "next-intl/server";
import { requireAdminModule } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { TIME_ZONE } from "@/lib/booking/weekdays";
import { PageHeader, SubNav } from "@/components/admin/ui";
import PromotionsManager, { type PromotionRow, type PromotionStatus } from "@/components/admin/PromotionsManager";

export async function generateMetadata({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  return { title: `${t("promotions")} — ZuriDrive Admin` };
}

export default async function PromotionsPage({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  const tDays = await getTranslations({ locale: params.locale, namespace: "days" });
  const session = await requireAdminModule("COMMUNICATIONS");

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
  const promotions = await prisma.promotion.findMany({
    orderBy: [{ isActive: "desc" }, { startsAt: "desc" }],
    take: 200,
    include: { _count: { select: { dismissals: true } } },
  });

  const rows: PromotionRow[] = promotions.map((p) => {
    const status: PromotionStatus = !p.isActive
      ? "off"
      : p.endsAt && p.endsAt <= now
        ? "ended"
        : p.startsAt > now
          ? "scheduled"
          : "live";
    const startDay = dayKey(p.startsAt);
    const endDay = p.endsAt ? dayKey(p.endsAt) : null;
    return {
      id: p.id,
      name: p.name,
      placement: p.placement,
      audience: p.audience,
      topOwnersFirstDays: p.topOwnersFirstUntil
        ? Math.max(0, Math.round((p.topOwnersFirstUntil.getTime() - p.startsAt.getTime()) / 86400000))
        : 0,
      pages: p.pages as PromotionRow["pages"],
      titleEn: p.titleEn,
      titleRw: p.titleRw,
      bodyEn: p.bodyEn,
      bodyRw: p.bodyRw,
      ctaEn: p.ctaEn,
      ctaRw: p.ctaRw,
      linkUrl: p.linkUrl,
      imageUrl: p.imageUrl,
      promoCode: p.promoCode,
      startDay,
      endDay,
      isActive: p.isActive,
      status,
      seen: p._count.dismissals,
      datesLabel: endDay ? `${dayLabel(startDay)} – ${dayLabel(endDay)}` : t("prFrom", { date: dayLabel(startDay) }),
    };
  });

  return (
    <div className="space-y-5">
      <PageHeader title={t("promotions")} subtitle={t("promotionsSub")} />
      <SubNav
        active="/admin/promotions"
        items={[
          { label: t("prTabPromotions"), href: "/admin/promotions", count: rows.filter((r) => r.status === "live").length },
          ...(session.user.role === "SUPER_ADMIN"
            ? [
                { label: t("prTabCodes"), href: "/admin/promotions/codes" },
                { label: t("prTabReferrals"), href: "/admin/promotions/referrals" },
              ]
            : []),
        ]}
      />
      <PromotionsManager rows={rows} />
    </div>
  );
}
