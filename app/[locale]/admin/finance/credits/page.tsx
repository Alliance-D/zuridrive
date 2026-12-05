/**
 * /admin/finance/credits — ZuriDrive credit
 *
 * Booking fees are never refunded in cash. When a trip falls through on the
 * owner's side, or the renter withdraws before the owner accepts, the fee
 * becomes credit toward the renter's next fee. Unspent credit is what the
 * platform owes in future fees; expired credit is no longer owed.
 */

import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { getEnumLabeller } from "@/lib/enum-labels";
import { requireAdminModule } from "@/lib/auth";
import { formatMoney } from "@/lib/currency";
import { FinanceNav } from "../nav";
import {
  PageHeader,
  StatCard,
  Card,
  Badge,
  EmptyRow,
  TableWrap,
  Th,
  Td,
} from "@/components/admin/ui";

export async function generateMetadata({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "finance" });
  return { title: `${t("navCredits")} — ZuriDrive Admin` };
}

export default async function AdminCreditsPage({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "finance" });
  const label = await getEnumLabeller(params.locale);
  await requireAdminModule("FINANCE_MANAGER");

  const now = new Date();
  const [rows, issued, outstanding, expired] = await Promise.all([
    prisma.renterCredit.findMany({
      include: {
        user: { select: { id: true, name: true, phone: true } },
        sourceBooking: { select: { id: true, reference: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.renterCredit.aggregate({ _sum: { amount: true } }),
    prisma.renterCredit.aggregate({
      _sum: { remaining: true },
      where: { remaining: { gt: 0 }, expiresAt: { gt: now } },
    }),
    prisma.renterCredit.aggregate({
      _sum: { remaining: true },
      where: { remaining: { gt: 0 }, expiresAt: { lte: now } },
    }),
  ]);

  const totalIssued = issued._sum.amount ?? 0;
  const totalOutstanding = outstanding._sum.remaining ?? 0;
  const totalExpired = expired._sum.remaining ?? 0;

  return (
    <div>
      <PageHeader title={t("navCredits")} subtitle={t("creditsSub")} />
      <FinanceNav active="/admin/finance/credits" locale={params.locale} />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("creditOutstanding")} value={formatMoney(totalOutstanding)} tone="dark" />
        <StatCard label={t("creditIssued")} value={formatMoney(totalIssued)} />
        <StatCard
          label={t("creditSpent")}
          value={formatMoney(Math.max(0, totalIssued - totalOutstanding - totalExpired))}
        />
        <StatCard label={t("creditExpired")} value={formatMoney(totalExpired)} />
      </div>

      <Card title={t("creditRecords", { count: rows.length })}>
        {rows.length === 0 ? (
          <EmptyRow>{t("noCreditYet")}</EmptyRow>
        ) : (
          <TableWrap>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-sand">
                  <Th>{t("colRenter")}</Th>
                  <Th>{t("colReason")}</Th>
                  <Th>{t("colBooking")}</Th>
                  <Th align="right">{t("colIssued")}</Th>
                  <Th align="right">{t("colRemaining")}</Th>
                  <Th>{t("colExpires")}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand">
                {rows.map((c) => {
                  const isExpired = c.expiresAt <= now;
                  return (
                    <tr key={c.id}>
                      <Td>
                        <Link href={`/admin/users/${c.user.id}`} className="font-medium text-ink hover:text-brand">
                          {c.user.name ?? c.user.phone}
                        </Link>
                      </Td>
                      <Td muted>
                        {label("creditReason", c.reason)}
                        {c.note && <span className="block text-[11px] text-ink-faint">{c.note}</span>}
                      </Td>
                      <Td muted>
                        {c.sourceBooking ? (
                          <Link href={`/admin/bookings/${c.sourceBooking.id}`} className="hover:text-brand">
                            {c.sourceBooking.reference}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </Td>
                      <Td align="right">{formatMoney(c.amount)}</Td>
                      <Td align="right">{formatMoney(c.remaining)}</Td>
                      <Td muted>
                        {isExpired && c.remaining > 0 ? (
                          <Badge tone="warn">{t("expired")}</Badge>
                        ) : (
                          formatDate(c.expiresAt, params.locale)
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
    </div>
  );
}
