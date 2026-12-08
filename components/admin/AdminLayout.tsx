"use client";

/**
 * AdminLayout — the admin console.
 *
 * The sidebar is filtered by the viewer's role modules. A sub-admin never sees
 * a link to a section they can't open. The server still enforces access on
 * every page and endpoint; hiding the link only avoids dead ends.
 *
 * Super admins see everything. The shell is components/app/AppShell, shared
 * with the owner workspace.
 */

import { useTranslations } from "next-intl";
import type { AdminRoleModule } from "@prisma/client";
import AppShell, { type ShellGroup, type ShellItem } from "@/components/app/AppShell";
import {
  LayoutDashboard,
  Users,
  Car,
  CalendarDays,
  Wallet,
  Scale,
  Star,
  MapPin,
  Map,
  Megaphone,
  BarChart3,
  LifeBuoy,
  Settings,
  History,
  TicketPercent,
  PanelsTopLeft,
  Tags,
  UserCog,
} from "lucide-react";

interface NavItem {
  /** Message key under the `admin` namespace, resolved at render. */
  labelKey: string;
  href: string;
  icon: React.ElementType;
  /** Module required to see this. null = super admin only. */
  module: AdminRoleModule | null;
}

const NAV: { groupKey?: string; items: NavItem[] }[] = [
  {
    items: [
      { labelKey: "overview", href: "/admin", icon: LayoutDashboard, module: null },
      { labelKey: "bookings", href: "/admin/bookings", icon: CalendarDays, module: "BOOKING_MANAGER" },
      { labelKey: "disputes", href: "/admin/disputes", icon: Scale, module: "BOOKING_MANAGER" },
    ],
  },
  {
    groupKey: "navGroupMarketplace",
    items: [
      { labelKey: "fleet", href: "/admin/fleet", icon: Car, module: "FLEET_MANAGER" },
      { labelKey: "users", href: "/admin/users", icon: Users, module: "USER_MANAGER" },
      { labelKey: "reviews", href: "/admin/reviews", icon: Star, module: "CONTENT_MODERATOR" },
      { labelKey: "locations", href: "/admin/locations", icon: MapPin, module: "CONTENT_MODERATOR" },
      { labelKey: "neighbourhoods", href: "/admin/neighborhoods", icon: Map, module: "CONTENT_MODERATOR" },
    ],
  },
  {
    groupKey: "navGroupMoney",
    items: [
      { labelKey: "finance", href: "/admin/finance", icon: Wallet, module: "FINANCE_MANAGER" },
      { labelKey: "plans", href: "/admin/plans", icon: Tags, module: null },
    ],
  },
  {
    groupKey: "navGroupPlatform",
    items: [
      { labelKey: "support", href: "/admin/support", icon: LifeBuoy, module: "SUPPORT_AGENT" },
      { labelKey: "notifications", href: "/admin/notifications", icon: Megaphone, module: "COMMUNICATIONS" },
      { labelKey: "promotions", href: "/admin/promotions", icon: TicketPercent, module: "COMMUNICATIONS" },
      { labelKey: "siteContent", href: "/admin/content", icon: PanelsTopLeft, module: "COMMUNICATIONS" },
      { labelKey: "analytics", href: "/admin/analytics", icon: BarChart3, module: "ANALYTICS_VIEWER" },
      { labelKey: "navTeam", href: "/admin/team", icon: UserCog, module: null },
      { labelKey: "settings", href: "/admin/settings", icon: Settings, module: null },
      { labelKey: "auditLog", href: "/admin/audit", icon: History, module: null },
    ],
  },
];

interface AdminLayoutProps {
  children: React.ReactNode;
  isSuperAdmin: boolean;
  roleModules: AdminRoleModule[];
  adminName: string;
  /** Open disputes, shown as a count beside Disputes. */
  openDisputes?: number;
}

export default function AdminLayout({
  children,
  isSuperAdmin,
  roleModules,
  adminName,
  openDisputes = 0,
}: AdminLayoutProps) {
  const t = useTranslations("admin");

  const canSee = (item: NavItem) => {
    if (isSuperAdmin) return true;
    if (item.module === null) return false; // super-admin-only sections
    return roleModules.includes(item.module);
  };

  const groups: ShellGroup[] = NAV.map((g) => ({
    label: g.groupKey ? t(g.groupKey) : undefined,
    items: g.items.filter(canSee).map(
      (i): ShellItem => ({
        href: i.href,
        label: t(i.labelKey),
        icon: i.icon,
        badge: i.href === "/admin/disputes" ? openDisputes : undefined,
      }),
    ),
  })).filter((g) => g.items.length > 0);

  return (
    <AppShell
      areaLabel={isSuperAdmin ? t("superAdmin") : t("admin")}
      homeHref="/admin"
      groups={groups}
      userName={adminName}
      sidebarNote={!isSuperAdmin ? t("roleNote") : undefined}
      showHelp={false}
    >
      {children}
    </AppShell>
  );
}
