/**
 * /owner/earnings — what the owner is paid, and their strikes
 *
 * Renters pay the owner directly at pickup: the rental less ZuriDrive's
 * booking fee, plus delivery and the deposit. ZuriDrive pays nothing out, so
 * there is no balance to request here. Every figure is read from the booking's
 * own price snapshot, which is written once and never recalculated, so it
 * reads the same whether or not online payments are switched on.
 */

import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/db";
import { requireOwnerProfile } from "@/lib/owner";
import { formatMoney } from "@/lib/currency";
import { formatDate } from "@/lib/dates";
import { routes } from "@/lib/routes";
import { getPlatformSettings } from "@/lib/platform-settings";
import { rentalDueAtPickup } from "@/lib/booking/fee";
import { Wallet, TrendingUp, Receipt, AlertTriangle } from "lucide-react";

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "owner" });
  return { title: `${t("earnings")} — ZuriDrive` };
}

const bookingSelect = {
  id: true,
  status: true,
  reference: true,
  startDate: true,
  tripEndedAt: true,
  totalDays: true,
  subtotal: true,
  commissionAmount: true,
  commissionRate: true,
  depositAmount: true,
  feeCreditApplied: true,
  car: { select: { make: true, model: true, year: true } },
  client: { select: { name: true } },
} as const;

export default async function OwnerEarningsPage({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "owner" });
  const { profile } = await requireOwnerProfile();

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [completed, upcoming, strikes, settings] = await Promise.all([
    prisma.booking.findMany({
      where: { car: { ownerId: profile.id }, status: "COMPLETED" },
      select: bookingSelect,
      orderBy: { tripEndedAt: "desc" },
    }),
    prisma.booking.findMany({
      where: {
        car: { ownerId: profile.id },
        status: { in: ["CONFIRMED", "ACTIVE"] },
      },
      select: bookingSelect,
      orderBy: { startDate: "asc" },
      take: 20,
    }),
    prisma.ownerStrike.findMany({
      where: { ownerId: profile.id },
      include: { booking: { select: { id: true, reference: true } } },
      orderBy: { createdAt: "desc" },
    }),
    getPlatformSettings(),
  ]);

  const lifetime = completed.reduce((s, b) => s + rentalDueAtPickup(b), 0);
  const thisMonth = completed
    .filter((b) => b.tripEndedAt && b.tripEndedAt >= monthStart)
    .reduce((s, b) => s + rentalDueAtPickup(b), 0);
  // Only trips not yet picked up: an active trip's money changed hands at pickup.
  const toCollect = upcoming
    .filter((b) => b.status === "CONFIRMED")
    .reduce((s, b) => s + rentalDueAtPickup(b), 0);
  const activeStrikes = strikes.filter((s) => !s.excusedAt).length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.01em] text-ink">{t("earnings")}</h1>
        <p className="text-sm text-ink-soft">{t("earningsSubDirect")}</p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl bg-brand p-4 text-white shadow-sm">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
            <Wallet className="h-4 w-4 text-accent" aria-hidden />
          </div>
          <p className="text-2xl font-bold">{formatMoney(toCollect)}</p>
          <p className="mt-0.5 text-xs text-white/80">{t("toCollectAtPickup")}</p>
        </div>

        <Stat icon={TrendingUp} value={formatMoney(thisMonth)} label={t("thisMonth")} />
        <Stat
          icon={Receipt}
          value={formatMoney(lifetime)}
          label={t("lifetimeEarnings")}
          hint={t("completedTripCount", { count: completed.length })}
        />
        <Stat
          icon={AlertTriangle}
          value={`${activeStrikes} / ${settings.ownerStrikeLimit}`}
          label={t("strikes")}
          tone={activeStrikes > 0 ? "warn" : undefined}
        />
      </div>

      {/* How it works */}
      <div className="border border-sand-dark rounded-[1.25rem] bg-white p-4">
        <h2 className="text-sm font-semibold text-ink">{t("howEarningsCalculated")}</h2>
        <p className="mt-1 text-xs text-ink-soft">{t("bookingFeeExplain")}</p>
        <p className="mt-2 text-xs text-ink-soft">
          {t("strikesExplain", { limit: settings.ownerStrikeLimit })}
        </p>
      </div>

      {/* Upcoming */}
      {upcoming.length > 0 && (
        <section className="border border-sand-dark rounded-[1.25rem] bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold text-ink">{t("upcomingPickups")}</h2>
          <TripTable
            rows={upcoming}
            dateOf={(b) => b.startDate}
            dateLabel={t("colPickup")}
            locale={params.locale}
            t={t}
          />
        </section>
      )}

      {/* Completed */}
      <section className="border border-sand-dark rounded-[1.25rem] bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold text-ink">{t("completedTrips")}</h2>
        {completed.length === 0 ? (
          <p className="rounded-xl bg-bone px-4 py-6 text-sm text-ink-soft">
            {t("noCompletedTrips")}
          </p>
        ) : (
          <TripTable
            rows={completed.slice(0, 50)}
            dateOf={(b) => b.tripEndedAt}
            dateLabel={t("colCompleted")}
            locale={params.locale}
            t={t}
          />
        )}
      </section>

      {/* Strikes */}
      {strikes.length > 0 && (
        <section className="border border-sand-dark rounded-[1.25rem] bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold text-ink">{t("strikes")}</h2>
          <ul className="divide-y divide-sand text-sm">
            {strikes.map((s) => (
              <li key={s.id} className="flex items-start justify-between gap-3 py-2.5">
                <div>
                  <Link
                    href={routes.ownerBookingDetail(s.booking.id)}
                    className="font-medium text-ink hover:text-brand"
                  >
                    {s.booking.reference}
                  </Link>
                  <p className="text-xs text-ink-soft">{s.reason}</p>
                </div>
                <div className="shrink-0 text-right text-xs">
                  <p className="text-ink-soft">{formatDate(s.createdAt, params.locale)}</p>
                  {s.excusedAt && (
                    <p className="font-semibold text-brand">{t("strikeExcused")}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

type Row = {
  id: string;
  reference: string;
  startDate: Date;
  tripEndedAt: Date | null;
  totalDays: number;
  subtotal: number;
  commissionAmount: number;
  depositAmount: number;
  feeCreditApplied: number;
  car: { make: string; model: string; year: number };
  client: { name: string | null };
};

function TripTable({
  rows,
  dateOf,
  dateLabel,
  locale,
  t,
}: {
  rows: Row[];
  dateOf: (b: Row) => Date | null;
  dateLabel: string;
  locale: string;
  t: (key: string) => string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] text-sm">
        <thead>
          <tr className="border-b border-sand text-left text-xs text-ink-faint">
            <th className="pb-2 font-medium">{t("colTrip")}</th>
            <th className="pb-2 font-medium">{dateLabel}</th>
            <th className="pb-2 text-right font-medium">{t("colRental")}</th>
            <th className="pb-2 text-right font-medium">{t("colBookingFee")}</th>
            <th className="pb-2 text-right font-medium">{t("colYouReceive")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-sand">
          {rows.map((b) => {
            const date = dateOf(b);
            return (
              <tr key={b.id}>
                <td className="py-2.5">
                  <Link
                    href={routes.ownerBookingDetail(b.id)}
                    className="font-medium text-ink hover:text-brand"
                  >
                    {b.car.year} {b.car.make} {b.car.model}
                  </Link>
                  <p className="text-[11px] text-ink-faint">
                    {b.reference} · {b.totalDays}d · {b.client.name ?? t("client")}
                  </p>
                </td>
                <td className="py-2.5 text-xs text-ink-soft">
                  {date ? formatDate(date, locale) : "—"}
                </td>
                <td className="py-2.5 text-right text-xs text-ink-soft">
                  {formatMoney(b.subtotal)}
                </td>
                <td className="py-2.5 text-right text-xs text-ink-soft">
                  −{formatMoney(b.commissionAmount)}
                </td>
                <td className="py-2.5 text-right font-semibold text-brand">
                  {formatMoney(rentalDueAtPickup(b))}
                  {b.depositAmount > 0 && (
                    <span className="block text-[11px] font-normal text-ink-faint">
                      + {formatMoney(b.depositAmount)} {t("depositShort")}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Stat({
  icon: Icon,
  value,
  label,
  hint,
  tone,
}: {
  icon: React.ElementType;
  value: string;
  label: string;
  hint?: string;
  tone?: "warn";
}) {
  return (
    <div className="border border-sand-dark rounded-[1.25rem] bg-white p-4">
      <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-sand">
        <Icon
          className={`h-4 w-4 ${tone === "warn" ? "text-warning-strong" : "text-brand"}`}
          aria-hidden
        />
      </div>
      <p className="text-2xl font-bold text-ink">{value}</p>
      <p className="mt-0.5 text-xs text-ink-soft">{label}</p>
      {hint && <p className="mt-1 text-[11px] text-ink-faint">{hint}</p>}
    </div>
  );
}
