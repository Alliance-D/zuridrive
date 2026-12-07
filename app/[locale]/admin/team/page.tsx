/**
 * /admin/team — sub-admin management
 *
 * Super Admin only. The record of every admin action is on /admin/audit.
 */

import { getTranslations } from "next-intl/server";
import { requireSuperAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader, Card, StatCard } from "@/components/admin/ui";
import { Link } from "@/i18n/navigation";
import TeamManager, { type TeamMember } from "@/components/admin/TeamManager";
import { ShieldCheck } from "lucide-react";

export async function generateMetadata({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  return { title: `${t("team")} — ZuriDrive Admin` };
}

export default async function AdminTeamPage({
  params,
}: {
  params: { locale: string };
}) {
  const t = await getTranslations({ locale: params.locale, namespace: "admin" });
  await requireSuperAdmin();

  const [superAdmins, subAdmins, activityTotal] = await Promise.all([
    prisma.user.findMany({
      where: { role: "SUPER_ADMIN" },
      select: { id: true, name: true, email: true, phone: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.user.findMany({
      where: { role: "SUB_ADMIN" },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        isSuspended: true,
        createdAt: true,
        subAdminProfile: { select: { roleModules: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.adminAction.count(),
  ]);

  const members: TeamMember[] = subAdmins.map((u) => ({
    id: u.id,
    name: u.name ?? u.email ?? t("adminFallback"),
    email: u.email,
    phone: u.phone,
    isSuspended: u.isSuspended,
    roleModules: u.subAdminProfile?.roleModules ?? [],
    createdAt: u.createdAt.toISOString(),
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("team")}
        subtitle={t("teamSub")}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("superAdmins")} value={superAdmins.length} tone="dark" />
        <StatCard label={t("subAdmins")} value={members.length} />
        <StatCard
          label={t("suspended")}
          value={members.filter((m) => m.isSuspended).length}
          tone={members.some((m) => m.isSuspended) ? "warn" : "default"}
        />
        <StatCard label={t("actionsLogged")} value={activityTotal} />
      </div>

      {/* Super admins — listed for visibility, not editable here */}
      <Card title={t("superAdmins")}>
        <ul className="space-y-1.5">
          {superAdmins.map((s) => (
            <li key={s.id} className="flex items-center gap-2 text-sm">
              <ShieldCheck className="h-4 w-4 shrink-0 text-accent" />
              <span className="font-medium text-ink">
                {s.name ?? s.email ?? t("superAdminFallback")}
              </span>
              <span className="text-xs text-ink-faint">{s.phone}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-ink-faint">
          {t("superAdminsNote")}
        </p>
      </Card>

      <div>
        <h2 className="mb-3 text-sm font-semibold text-ink">{t("subAdmins")}</h2>
        <TeamManager members={members} />
      </div>

      {/* The full record lives on its own page */}
      <Card
        title={t("auditCardTitle")}
        action={
          <Link href="/admin/audit" className="text-sm font-semibold text-brand hover:underline">
            {t("auditOpen")}
          </Link>
        }
      >
        <p className="text-sm text-ink-soft">{t("auditCardBody", { count: activityTotal })}</p>
      </Card>
    </div>
  );
}
