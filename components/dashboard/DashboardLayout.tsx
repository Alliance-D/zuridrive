"use client";

/**
 * DashboardLayout — the renter's account area.
 *
 * Renters are mostly on the public site, so their area keeps the public
 * navigation (find a car, how it works) and adds a row of tabs for the places
 * they move between: overview, trips, credit, notifications and profile.
 * Owners and admins get the sidebar shell instead (components/app/AppShell).
 */

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import Navbar from "@/components/navbar";
import { LayoutDashboard, CalendarDays, Wallet, Bell, User, Gift } from "lucide-react";
import { useInvitesOn } from "@/components/referrals/InvitesContext";

const TABS = [
  { labelKey: "overview", href: "/dashboard", icon: LayoutDashboard },
  { labelKey: "bookings", href: "/dashboard/bookings", icon: CalendarDays },
  { labelKey: "credit", href: "/dashboard/credit", icon: Wallet },
  { labelKey: "invite", href: "/dashboard/invite", icon: Gift },
  { labelKey: "notifications", href: "/dashboard/notifications", icon: Bell },
  { labelKey: "myProfile", href: "/dashboard/profile", icon: User },
];

interface DashboardLayoutProps {
  children: React.ReactNode;
  /** Unread notification count from server */
  notificationCount?: number;
}

export default function DashboardLayout({
  children,
  notificationCount = 0,
}: DashboardLayoutProps) {
  const t = useTranslations("dashboard");
  const pathname = usePathname();
  // The invite tab only while referrals are switched on.
  const invitesOn = useInvitesOn();
  const tabs = TABS.filter((tab) => invitesOn || tab.href !== "/dashboard/invite");

  // Longest matching href wins, so /dashboard/bookings/x highlights Bookings.
  const active =
    [...tabs]
      .sort((a, b) => b.href.length - a.href.length)
      .find((tab) => pathname === tab.href || pathname.startsWith(tab.href + "/"))?.href ??
    "/dashboard";

  return (
    <div className="min-h-screen bg-bone font-sans">
      <Navbar />

      <div className="border-b border-sand-dark bg-white pt-[var(--nav-height)]">
        <nav
          className="container flex gap-1 overflow-x-auto py-2 scrollbar-none"
          aria-label={t("overview")}
        >
          {tabs.map(({ labelKey, href, icon: Icon }) => {
            const isActive = active === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold no-underline transition-colors ${
                  isActive ? "bg-brand-wash text-brand" : "text-ink-soft hover:bg-bone hover:text-ink"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden />
                {t(labelKey)}
                {href === "/dashboard/notifications" && notificationCount > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-ink">
                    {notificationCount > 9 ? "9+" : notificationCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <main className="container py-8">{children}</main>
    </div>
  );
}
