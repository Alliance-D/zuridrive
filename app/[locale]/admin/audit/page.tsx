/**
 * /admin/audit — the audit log
 *
 * Every admin and sub-admin action, newest first, with who did it, why, and
 * the old and new value where the action stored them. Super Admin only.
 * Nothing here can edit or delete an entry: the page only reads.
 */

import { getTranslations } from "next-intl/server";
import { Lock } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { TIME_ZONE } from "@/lib/booking/weekdays";
import { getEnumLabeller } from "@/lib/enum-labels";
import { AUDIT_CATEGORIES, actionsIn, beforeAfter, categoryOf, type AuditCategory } from "@/lib/audit-log";
import { PageHeader, Badge, EmptyRow, SubNav, TableWrap, Th } from "@/components/admin/ui";

const PAGE_SIZE = 50;

export async function generateMetadata({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  return { title: `${t("auditLog")} — ZuriDrive Admin` };
}

/** Kigali calendar date as "2026-12-06", for comparing days. */
function kigaliDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(d);
}

export default async function AuditLogPage({
  params,
  searchParams,
}: {
  params: { locale: string };
  searchParams: { cat?: string; page?: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  const enumLabel = await getEnumLabeller(params.locale);
  await requireSuperAdmin();

  const cat = (AUDIT_CATEGORIES as readonly string[]).includes(searchParams.cat ?? "")
    ? (searchParams.cat as AuditCategory)
    : null;
  const page = Math.max(1, Math.floor(Number(searchParams.page) || 1));
  const where = cat ? { actionType: { in: actionsIn(cat) } } : {};

  const [entries, total] = await Promise.all([
    prisma.adminAction.findMany({
      where,
      include: { actor: { select: { name: true, email: true, role: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.adminAction.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const catLabel: Record<AuditCategory, string> = {
    money: t("auditCatMoney"),
    settings: t("auditCatSettings"),
    users: t("auditCatUsers"),
    listings: t("auditCatListings"),
    bookings: t("auditCatBookings"),
    content: t("auditCatContent"),
  };
  const catTone: Record<AuditCategory, "success" | "neutral" | "info" | "warn"> = {
    money: "success",
    settings: "neutral",
    users: "info",
    listings: "neutral",
    bookings: "warn",
    content: "neutral",
  };

  const today = kigaliDay(new Date());
  const yesterday = kigaliDay(new Date(Date.now() - 86_400_000));
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });
  // Month names from messages: browsers have no Kinyarwanda ones.
  const tDays = await getTranslations({ locale: params.locale, namespace: "days" });
  const months = [
    tDays("january"), tDays("february"), tDays("march"), tDays("april"), tDays("may"), tDays("june"),
    tDays("july"), tDays("august"), tDays("september"), tDays("october"), tDays("november"), tDays("december"),
  ];
  const when = (d: Date) => {
    const day = kigaliDay(d);
    if (day === today) return t("auditToday", { time: time.format(d) });
    if (day === yesterday) return t("auditYesterday", { time: time.format(d) });
    const [y, m, dd] = day.split("-").map(Number);
    return `${dd} ${months[m - 1]} ${y}, ${time.format(d)}`;
  };

  const href = (c: AuditCategory | null, p = 1) => {
    const q = new URLSearchParams();
    if (c) q.set("cat", c);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return `/admin/audit${s ? `?${s}` : ""}`;
  };
  const exportHref = `/api/admin/audit/export${cat ? `?cat=${cat}` : ""}`;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("auditLog")}
        subtitle={t("auditSub")}
        action={
          <a href={exportHref} className="btn btn-secondary shrink-0">
            {t("auditExport")}
          </a>
        }
      />

      <SubNav
        active={href(cat)}
        items={[
          { label: t("auditCatAll"), href: href(null) },
          ...AUDIT_CATEGORIES.map((c) => ({ label: catLabel[c], href: href(c) })),
        ]}
      />

      <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
        {entries.length === 0 ? (
          <EmptyRow>{t("auditEmpty")}</EmptyRow>
        ) : (
          <TableWrap>
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <Th>{t("auditWhen")}</Th>
                  <Th>{t("auditWho")}</Th>
                  <Th>{t("auditWhat")}</Th>
                  <Th>{t("auditBeforeAfter")}</Th>
                  <Th>{""}</Th>
                </tr>
              </thead>
              <tbody>
                {entries.map((a) => {
                  const change = beforeAfter(a.metadata);
                  // Some entries' description is the change itself; then name the action instead.
                  const what = change && change === a.description ? enumLabel("adminAction", a.actionType) : a.description;
                  const c = categoryOf(a.actionType);
                  return (
                    <tr key={a.id} className="align-top">
                      <td className="whitespace-nowrap border-b border-sand-dark py-3 pr-4 text-sm font-semibold text-ink">
                        {when(a.createdAt)}
                      </td>
                      <td className="whitespace-nowrap border-b border-sand-dark py-3 pr-4 text-sm">
                        <span className="block font-semibold text-ink">
                          {a.actor.name ?? a.actor.email ?? t("adminFallback")}
                        </span>
                        <span className="text-xs text-ink-soft">
                          {a.actor.role === "SUPER_ADMIN" ? t("auditRoleSuper") : t("auditRoleSub")}
                        </span>
                      </td>
                      <td className="min-w-[18rem] max-w-[34rem] border-b border-sand-dark py-3 pr-4 text-sm text-ink-soft">
                        {what}
                        {a.reason && (
                          <span className="mt-0.5 block text-ink">{t("reasonLabel", { reason: a.reason })}</span>
                        )}
                      </td>
                      <td className="min-w-[10rem] max-w-[22rem] border-b border-sand-dark py-3 pr-4 text-sm text-ink-soft">
                        {change ?? "—"}
                      </td>
                      <td className="whitespace-nowrap border-b border-sand-dark py-3 text-right">
                        <Badge tone={catTone[c]}>{catLabel[c]}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}

        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-center gap-4 text-sm">
            {page > 1 && (
              <a href={href(cat, page - 1)} className="font-semibold text-brand hover:underline">{t("previous")}</a>
            )}
            <span className="text-ink-soft">{t("pageOf", { page, total: totalPages })}</span>
            {page < totalPages && (
              <a href={href(cat, page + 1)} className="font-semibold text-brand hover:underline">{t("next")}</a>
            )}
          </div>
        )}
      </section>

      <p className="flex items-start gap-3 rounded-[1.25rem] bg-sand px-5 py-4 text-sm text-ink-soft">
        <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {t("auditFooter")}
      </p>
    </div>
  );
}
