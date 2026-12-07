/**
 * /admin/fleet/featured — featured cars
 *
 * Which cars are featured, why, until when and where they show, in order.
 * The admin can pick or remove cars, change the order, and set how
 * featuring works. Fleet Manager or Super Admin. See lib/featured.ts.
 */

import { getTranslations } from "next-intl/server";
import { requireAdminModule } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getPlatformSettings } from "@/lib/platform-settings";
import { HOME_ROW_SIZE } from "@/lib/featured";
import { TIME_ZONE } from "@/lib/booking/weekdays";
import { PageHeader, SubNav } from "@/components/admin/ui";
import FeaturedCarsManager, { type FeaturedRow, type CandidateCar } from "@/components/admin/FeaturedCarsManager";

export async function generateMetadata({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  return { title: `${t("featuredTitle")} — ZuriDrive Admin` };
}

export default async function FeaturedCarsPage({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  const tDays = await getTranslations({ locale: params.locale, namespace: "days" });
  await requireAdminModule("FLEET_MANAGER");

  const months = [
    tDays("january"), tDays("february"), tDays("march"), tDays("april"), tDays("may"), tDays("june"),
    tDays("july"), tDays("august"), tDays("september"), tDays("october"), tDays("november"), tDays("december"),
  ];
  const kigaliDate = (d: Date) => {
    const [y, m, dd] = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(d).split("-").map(Number);
    return `${dd} ${months[m - 1]} ${y}`;
  };

  const [settings, ranked, live] = await Promise.all([
    getPlatformSettings(),
    prisma.car.findMany({
      where: { featuredRank: { not: null } },
      orderBy: { featuredRank: "asc" },
      select: {
        id: true, make: true, model: true, year: true,
        isFeatured: true, featuredByAdmin: true, featuredUntil: true, featuredRank: true,
        owner: {
          select: {
            user: { select: { name: true } },
            subscriptions: {
              where: { status: { in: ["ACTIVE", "TRIAL"] } },
              orderBy: { startedAt: "desc" },
              take: 1,
              select: { plan: { select: { name: true, isFeatured: true } } },
            },
          },
        },
        locations: {
          where: { isApproved: true },
          take: 1,
          select: { neighborhood: { select: { name: true, city: true } } },
        },
      },
    }),
    prisma.car.findMany({
      where: { status: "LIVE", isActive: true, featuredByAdmin: false },
      orderBy: [{ make: "asc" }, { model: "asc" }],
      take: 500,
      select: { id: true, make: true, model: true, year: true, licensePlate: true, owner: { select: { user: { select: { name: true } } } } },
    }),
  ]);

  const rows: FeaturedRow[] = ranked.map((c) => {
    const plan = c.owner.subscriptions[0]?.plan ?? null;
    const fromPlan = Boolean(settings.featuredFromPlans && plan?.isFeatured);
    const place = c.locations[0]?.neighborhood;
    return {
      id: c.id,
      rank: c.featuredRank ?? 0,
      name: `${c.make} ${c.model} · ${c.year}`,
      area: place ? `${place.name}, ${place.city}` : null,
      owner: c.owner.user.name ?? "—",
      plan: plan?.name ?? null,
      byAdmin: c.featuredByAdmin,
      fromPlan,
      until: c.featuredByAdmin && c.featuredUntil ? kigaliDate(c.featuredUntil) : null,
      showing: c.isFeatured,
      onHome: c.isFeatured && settings.featuredHomeRow && (c.featuredRank ?? 99) <= HOME_ROW_SIZE,
      inSearch: c.isFeatured && settings.featuredInSearch,
    };
  });

  const candidates: CandidateCar[] = live.map((c) => ({
    id: c.id,
    label: `${c.year} ${c.make} ${c.model} · ${c.licensePlate}`,
    owner: c.owner.user.name ?? "—",
  }));

  return (
    <div className="space-y-5">
      <PageHeader title={t("featuredTitle")} subtitle={t("featuredSub")} />
      <SubNav
        active="/admin/fleet/featured"
        items={[
          { label: t("awaitingReview"), href: "/admin/fleet?status=PENDING_APPROVAL" },
          { label: t("live"), href: "/admin/fleet?status=LIVE" },
          { label: t("featuredTab"), href: "/admin/fleet/featured", count: rows.filter((r) => r.showing).length },
          { label: t("draft"), href: "/admin/fleet?status=DRAFT" },
          { label: t("suspended"), href: "/admin/fleet?status=SUSPENDED" },
          { label: t("all"), href: "/admin/fleet?status=ALL" },
        ]}
      />
      <FeaturedCarsManager
        rows={rows}
        candidates={candidates}
        settings={{
          featuredInSearch: settings.featuredInSearch,
          featuredHomeRow: settings.featuredHomeRow,
          featuredFromPlans: settings.featuredFromPlans,
          featuredMax: settings.featuredMax,
        }}
        homeRowSize={HOME_ROW_SIZE}
      />
    </div>
  );
}
