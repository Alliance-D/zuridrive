/**
 * /admin — "Today on ZuriDrive"
 *
 * Every figure is a live count. Three parts:
 *   • the headline numbers for the month
 *   • what is waiting on the team, oldest first, with how long it has waited
 *   • system health: SMS delivery, the last reconciliation run, and requests
 *     stuck waiting for their booking fee
 */

import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/currency";
import { StatCard, Card, EmptyRow } from "@/components/admin/ui";
import {
  ArrowRight, Scale, Car, Landmark, LifeBuoy, MapPin,
  CheckCircle2, AlertTriangle, type LucideIcon,
} from "lucide-react";

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  return { title: `${t("admin")} — ZuriDrive` };
}

const HOUR = 60 * 60 * 1000;
/** Africa's Talking statuses that mean the message left for the network. */
const SMS_OK = ["Success", "Sent", "Submitted", "Buffered", "Delivered"];

export default async function AdminOverviewPage({
  params,
}: {
  params: { locale: string };
}) {
  const locale = params.locale;
  const t = await getTranslations({ locale, namespace: "admin" });
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const dayAgo = new Date(now.getTime() - 24 * HOUR);
  const bankWhere = { method: "BANK_TRANSFER", status: "PENDING", proofUrl: { not: null }, isVoided: false } as const;
  const disputeWhere = { status: { in: ["OPEN", "UNDER_REVIEW"] } };

  const [
    bookingsThisMonth,
    feesThisMonth,
    awaitingOwner,
    openDisputes,
    creditOutstanding,
    liveCars,
    userCount,
    bank,
    cars,
    disputes,
    tickets,
    spots,
    smsTotal,
    smsFailed,
    lastRecon,
    stuckUnpaid,
  ] = await Promise.all([
    prisma.booking.count({ where: { createdAt: { gte: monthStart } } }),
    prisma.commission.aggregate({
      _sum: { commissionAmount: true },
      where: { booking: { status: "COMPLETED", tripEndedAt: { gte: monthStart } } },
    }),
    prisma.booking.count({ where: { status: "AWAITING_OWNER_CONFIRMATION" } }),
    prisma.dispute.count({ where: disputeWhere }),
    prisma.renterCredit.aggregate({
      _sum: { remaining: true },
      where: { remaining: { gt: 0 }, expiresAt: { gt: now } },
    }),
    prisma.car.count({ where: { status: "LIVE", isActive: true } }),
    prisma.user.count(),
    queue(prisma.payment.count({ where: bankWhere }), prisma.payment.findFirst({ where: bankWhere, orderBy: { createdAt: "asc" }, select: { createdAt: true } })),
    queue(prisma.car.count({ where: { status: "PENDING_APPROVAL" } }), prisma.car.findFirst({ where: { status: "PENDING_APPROVAL" }, orderBy: { updatedAt: "asc" }, select: { createdAt: true, updatedAt: true } }).then((c) => c && { createdAt: c.updatedAt })),
    queue(prisma.dispute.count({ where: disputeWhere }), prisma.dispute.findFirst({ where: disputeWhere, orderBy: { createdAt: "asc" }, select: { createdAt: true } })),
    queue(prisma.supportTicket.count({ where: { status: "OPEN" } }), prisma.supportTicket.findFirst({ where: { status: "OPEN" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } })),
    queue(prisma.ownerLocation.count({ where: { isApproved: false } }), prisma.ownerLocation.findFirst({ where: { isApproved: false }, orderBy: { createdAt: "asc" }, select: { createdAt: true } })),
    prisma.smsLog.count({ where: { createdAt: { gte: dayAgo } } }),
    prisma.smsLog.count({ where: { createdAt: { gte: dayAgo }, OR: [{ status: null }, { status: { notIn: SMS_OK } }] } }),
    prisma.reconciliationLog.findFirst({ orderBy: { runAt: "desc" }, select: { runAt: true, hasMismatch: true } }),
    prisma.booking.count({ where: { status: "PENDING_PAYMENT", createdAt: { lt: dayAgo } } }),
  ]);

  const queues: { key: string; hint: string; icon: LucideIcon; href: string; q: Queue }[] = [
    { key: "queueDisputes", hint: "queueDisputesHint", icon: Scale, href: "/admin/disputes", q: disputes },
    { key: "queueCarsApproval", hint: "queueCarsHint", icon: Car, href: "/admin/fleet", q: cars },
    { key: "queueBankTransfers", hint: "queueBankHint", icon: Landmark, href: "/admin/finance/payments", q: bank },
    { key: "queueSupport", hint: "queueSupportHint", icon: LifeBuoy, href: "/admin/support", q: tickets },
    { key: "queueSpots", hint: "queueSpotsHint", icon: MapPin, href: "/admin/locations", q: spots },
  ];
  const waiting = queues.filter((x) => x.q.count > 0).sort((a, b) => b.q.ageMs - a.q.ageMs);

  const age = (ms: number) => {
    const h = Math.floor(ms / HOUR);
    return h < 1 ? t("ageUnderHour") : h < 48 ? t("ageHours", { count: h }) : t("ageDays", { count: Math.floor(h / 24) });
  };

  const today = now.toLocaleDateString(locale === "rw" ? "rw-RW" : "en-GB", {
    weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Kigali",
  });

  const health: { label: string; value: string; ok: boolean }[] = [
    {
      label: t("healthSms"),
      value: smsTotal === 0 ? t("healthSmsNone") : t("healthSmsValue", { failed: smsFailed, total: smsTotal }),
      ok: smsFailed === 0,
    },
    {
      label: t("healthRecon"),
      value: !lastRecon
        ? t("healthReconNever")
        : lastRecon.hasMismatch
          ? t("healthReconMismatch", { age: age(now.getTime() - lastRecon.runAt.getTime()) })
          : t("healthReconOk", { age: age(now.getTime() - lastRecon.runAt.getTime()) }),
      // A balanced run that is days old says nothing about today.
      ok: !!lastRecon && !lastRecon.hasMismatch && now.getTime() - lastRecon.runAt.getTime() < 48 * HOUR,
    },
    {
      label: t("healthUnpaid"),
      value: t("healthUnpaidValue", { count: stuckUnpaid }),
      ok: stuckUnpaid === 0,
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.01em] text-ink">{t("todayTitle")}</h1>
        <p className="mt-1 text-[15px] text-ink-soft">
          {today} · {waiting.length > 0 ? t("thingsWaiting", { count: waiting.reduce((s, x) => s + x.q.count, 0) }) : t("allQueuesClear")}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("bookingsThisMonth")} value={bookingsThisMonth} />
        <StatCard label={t("commissionThisMonth")} value={formatMoney(feesThisMonth._sum.commissionAmount ?? 0)} hint={t("feesHint")} />
        <StatCard label={t("awaitingOwnerStat")} value={awaitingOwner} hint={t("awaitingOwnerHint")} />
        <StatCard label={t("openDisputes")} value={openDisputes} tone={openDisputes > 0 ? "warn" : "default"} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card title={t("waitingOnTeam")}>
          {waiting.length === 0 ? (
            <EmptyRow>{t("allQueuesClear")}</EmptyRow>
          ) : (
            <ul className="divide-y divide-sand-dark">
              {waiting.map(({ key, hint, icon: Icon, href, q }) => (
                <li key={key}>
                  <Link href={href} className="flex items-center gap-3 py-3 no-underline hover:opacity-80">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-wash text-brand">
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold text-ink">
                        {t(key)} <span className="text-ink-soft">· {q.count}</span>
                      </span>
                      <span className="block text-sm text-ink-soft">{t(hint)}</span>
                    </span>
                    <span
                      className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        q.ageMs > 24 * HOUR ? "bg-danger-bg text-danger" : "bg-accent/20 text-accent-ink"
                      }`}
                    >
                      {t("oldest", { age: age(q.ageMs) })}
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-ink-soft" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-5">
          <Card title={t("systemHealth")}>
            <ul className="flex flex-col gap-3">
              {health.map((h) => (
                <li key={h.label} className="flex items-start gap-2.5">
                  {h.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" aria-hidden />
                  )}
                  <span>
                    <span className="block text-sm font-semibold text-ink">{h.label}</span>
                    <span className="block text-sm text-ink-soft">{h.value}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          <Card title={t("platformTitle")}>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-ink-soft">{t("carsLive")}</dt>
                <dd className="text-lg font-bold text-ink">{liveCars}</dd>
              </div>
              <div>
                <dt className="text-ink-soft">{t("usersStat")}</dt>
                <dd className="text-lg font-bold text-ink">{userCount}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-ink-soft">{t("creditOutstanding")}</dt>
                <dd className="text-lg font-bold text-ink">{formatMoney(creditOutstanding._sum.remaining ?? 0)}</dd>
                <dd className="text-xs text-ink-soft">{t("creditOutstandingHint")}</dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}

interface Queue {
  count: number;
  ageMs: number;
}

/** A count plus how long its oldest item has waited. */
async function queue(
  count: Promise<number>,
  oldest: Promise<{ createdAt: Date } | null>,
): Promise<Queue> {
  const [n, o] = await Promise.all([count, oldest]);
  return { count: n, ageMs: o ? Date.now() - o.createdAt.getTime() : 0 };
}
