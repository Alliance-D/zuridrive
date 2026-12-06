/**
 * /dashboard/credit — the renter's ZuriDrive credit
 *
 * Credit comes from a booking fee when the trip did not go ahead and it was
 * not the renter's doing (or they withdrew before the owner accepted). It is
 * spent automatically on the next booking fee, belongs to this account only,
 * cannot be cashed out, and expires. See lib/booking/fee.ts.
 */

import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { loginPath } from "@/lib/navigation";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/currency";
import { formatDate } from "@/lib/dates";
import { getEnumLabeller } from "@/lib/enum-labels";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Link } from "@/i18n/navigation";
import { Wallet } from "lucide-react";

export async function generateMetadata({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "dashboard" });
  return { title: `${t("credit")} — ZuriDrive` };
}

export default async function RenterCreditPage({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "dashboard" });
  const label = await getEnumLabeller(params.locale);
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect(await loginPath("/dashboard/credit"));

  const now = new Date();
  const [credits, unreadCount] = await Promise.all([
    prisma.renterCredit.findMany({
      where: { userId: session.user.id },
      include: { sourceBooking: { select: { id: true, reference: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.notification.count({ where: { userId: session.user.id, isRead: false } }),
  ]);

  const usable = credits.filter((c) => c.remaining > 0 && c.expiresAt > now);
  const available = usable.reduce((s, c) => s + c.remaining, 0);
  const nextExpiry = usable
    .map((c) => c.expiresAt)
    .sort((a, b) => a.getTime() - b.getTime())[0];

  return (
    <DashboardLayout notificationCount={unreadCount}>
      <div className="mb-4">
        <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.01em] text-ink">{t("credit")}</h1>
        <p className="text-sm text-ink-soft">{t("creditSub")}</p>
      </div>

      <div className="mb-4 rounded-2xl bg-brand p-5 text-white shadow-sm">
        <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
          <Wallet className="h-4 w-4 text-accent" aria-hidden />
        </div>
        <p className="text-3xl font-bold">{formatMoney(available)}</p>
        <p className="mt-1 text-sm text-white/80">
          {nextExpiry
            ? t("creditAvailableUntil", { date: formatDate(nextExpiry, params.locale) })
            : t("creditNone")}
        </p>
      </div>

      <div className="border border-sand-dark mb-4 rounded-[1.25rem] bg-white p-4 text-sm text-ink-soft">
        <h2 className="mb-1 text-sm font-semibold text-ink">{t("creditHowTitle")}</h2>
        <p>{t("creditHowBody")}</p>
      </div>

      <section className="border border-sand-dark rounded-[1.25rem] bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold text-ink">{t("creditHistory")}</h2>
        {credits.length === 0 ? (
          <p className="rounded-xl bg-bone px-4 py-6 text-sm text-ink-soft">
            {t("creditEmpty")}
          </p>
        ) : (
          <ul className="divide-y divide-sand text-sm">
            {credits.map((c) => {
              const expired = c.expiresAt <= now;
              return (
                <li key={c.id} className="flex items-start justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium text-ink">{label("creditReason", c.reason)}</p>
                    {c.sourceBooking && (
                      <Link
                        href={`/dashboard/bookings/${c.sourceBooking.id}`}
                        className="text-xs text-ink-soft hover:text-brand"
                      >
                        {c.sourceBooking.reference}
                      </Link>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-semibold text-ink">
                      {formatMoney(c.remaining)}
                      {c.remaining !== c.amount && (
                        <span className="ml-1 text-xs font-normal text-ink-faint">
                          / {formatMoney(c.amount)}
                        </span>
                      )}
                    </p>
                    <p className={`text-xs ${expired ? "text-danger-strong" : "text-ink-faint"}`}>
                      {expired
                        ? t("creditExpiredOn", { date: formatDate(c.expiresAt, params.locale) })
                        : t("creditExpiresOn", { date: formatDate(c.expiresAt, params.locale) })}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </DashboardLayout>
  );
}
