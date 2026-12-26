/**
 * /admin/users — client and owner accounts
 *
 * Admin accounts are deliberately excluded — they're managed at /admin/team by
 * a Super Admin, so User Manager can't be used as an escalation path.
 */

import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { getEnumLabeller } from "@/lib/enum-labels";
import { requireAdminModule } from "@/lib/auth";
import {
  PageHeader,
  StatCard,
  Card,
  Badge,
  EmptyRow,
  SubNav,
} from "@/components/admin/ui";
import ModerationActions from "@/components/admin/ModerationActions";
import CreateOwnerButton from "@/components/admin/CreateOwnerButton";
import type { Prisma, UserRole } from "@prisma/client";
import { Search, BadgeCheck, Car, CalendarDays } from "lucide-react";

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  return { title: `${t("users")} — ZuriDrive Admin` };
}

export default async function AdminUsersPage({
  params,
  searchParams,
}: {
  params: { locale: string };
  searchParams: { role?: string; q?: string; status?: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  const label = await getEnumLabeller(params.locale);
  const session = await requireAdminModule("USER_MANAGER");

  const role = searchParams.role ?? "ALL";
  const status = searchParams.status ?? "ALL";
  const q = searchParams.q?.trim() ?? "";

  const where: Prisma.UserWhereInput = {
    // Never surface admins here.
    role:
      role === "ALL"
        ? { in: ["CLIENT", "OWNER"] }
        : (role as UserRole),
    ...(status === "SUSPENDED" ? { isSuspended: true } : {}),
    ...(status === "UNVERIFIED" ? { phoneVerifiedAt: null } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { phone: { contains: q } },
            { email: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [users, clientCount, ownerCount, suspendedCount] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        role: true,
        isSuspended: true,
        phoneVerifiedAt: true,
        createdAt: true,
        _count: { select: { bookingsAsClient: true } },
        carOwnerProfile: { select: { _count: { select: { cars: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.user.count({ where: { role: "CLIENT" } }),
    prisma.user.count({ where: { role: "OWNER" } }),
    prisma.user.count({
      where: { role: { in: ["CLIENT", "OWNER"] }, isSuspended: true },
    }),
  ]);

  return (
    <div>
      <PageHeader
        title={t("users")}
        subtitle={t("usersSub")}
        action={session.user.role === "SUPER_ADMIN" ? <CreateOwnerButton /> : undefined}
      />

      <SubNav
        active={`/admin/users?role=${role}`}
        items={[
          { label: t("all"), href: "/admin/users?role=ALL" },
          { label: t("clients"), href: "/admin/users?role=CLIENT" },
          { label: t("owners"), href: "/admin/users?role=OWNER" },
          {
            label: t("suspended"),
            href: "/admin/users?role=ALL&status=SUSPENDED",
            count: suspendedCount,
          },
        ]}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("clients")} value={clientCount} tone="dark" />
        <StatCard label={t("owners")} value={ownerCount} />
        <StatCard
          label={t("suspended")}
          value={suspendedCount}
          tone={suspendedCount > 0 ? "warn" : "default"}
        />
        <StatCard label={t("showing")} value={users.length} />
      </div>

      <form className="mb-4" action="/admin/users">
        <input type="hidden" name="role" value={role} />
        <input type="hidden" name="status" value={status} />
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
          <input
            name="q"
            defaultValue={q}
            placeholder={t("searchUsers")}
            className="w-full rounded-lg border border-sand-dark bg-white py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
        </div>
      </form>

      <Card title={t("usersCount", { count: users.length })}>
        {users.length === 0 ? (
          <EmptyRow>
            {q ? t("nothingMatches", { q }) : t("noUsersInView")}
          </EmptyRow>
        ) : (
          <ul className="divide-y divide-sand">
            {users.map((u) => (
              <li key={u.id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/users/${u.id}`}
                        className="text-sm font-semibold text-ink hover:text-brand hover:underline"
                      >
                        {u.name ?? t("unnamed")}
                      </Link>
                      <Badge tone={u.role === "OWNER" ? "info" : "neutral"}>
                        {label("userRole", u.role)}
                      </Badge>
                      {u.isSuspended && <Badge tone="danger">{t("suspended")}</Badge>}
                      {u.phoneVerifiedAt && (
                        <span className="flex items-center gap-0.5 text-[10px] font-semibold text-success">
                          <BadgeCheck className="h-3 w-3" />
                          {t("phoneVerified")}
                        </span>
                      )}
                    </div>

                    <p className="mt-0.5 text-xs text-ink-soft">
                      {u.phone}
                      {u.email ? ` · ${u.email}` : ""}
                    </p>

                    <p className="mt-0.5 flex flex-wrap items-center gap-3 text-[11px] text-ink-faint">
                      <span className="flex items-center gap-1">
                        <CalendarDays className="h-2.5 w-2.5" />
                        {t("bookingCount", {
                          count: u._count.bookingsAsClient,
                        })}
                      </span>
                      {u.carOwnerProfile && (
                        <span className="flex items-center gap-1">
                          <Car className="h-2.5 w-2.5" />
                          {t("carCount", {
                            count: u.carOwnerProfile._count.cars,
                          })}
                        </span>
                      )}
                      <span>
                        {t("joinedOn", {
                          date: formatDate(u.createdAt, params.locale),
                        })}
                      </span>
                    </p>
                  </div>

                  <div className="flex w-full flex-wrap items-center gap-1.5 lg:w-auto">
                    {/* The account page has their bookings, the audit trail and "View as this user". */}
                    <Link
                      href={`/admin/users/${u.id}`}
                      className="rounded-lg border border-sand-dark px-2.5 py-1.5 text-[11px] font-semibold text-ink-muted hover:border-brand hover:text-brand"
                    >
                      {t("openAccount")}
                    </Link>
                    <ModerationActions
                      endpoint={`/api/admin/users/${u.id}`}
                      actions={[
                        u.isSuspended
                          ? { id: "unsuspend", label: t("reinstate"), tone: "primary" as const }
                          : {
                              id: "suspend",
                              label: t("suspend"),
                              tone: "warn" as const,
                              needsReason: true,
                              reasonPlaceholder: t("suspendReason"),
                              warning: t("suspendWarning"),
                            },
                        {
                          id: "delete",
                          label: t("delete"),
                          tone: "danger" as const,
                          needsReason: true,
                          reasonPlaceholder: t("deleteReason"),
                          warning: t("deleteWarning"),
                        },
                      ]}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
