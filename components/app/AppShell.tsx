"use client";

/**
 * AppShell — the working area shared by owners and admins.
 *
 * A white sidebar (logo, the area's name, grouped links, a help card) beside a
 * thin top bar (language, notifications, account menu). The owner and admin
 * layouts decide what goes in the sidebar; this only draws it.
 *
 * Below lg the sidebar becomes a drawer opened from the top bar.
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { signOut } from "next-auth/react";
import { ArrowLeft, Bell, ChevronDown, LogOut, Menu, User, X } from "lucide-react";
import Logo from "@/components/brand/Logo";
import LanguageSwitcher from "@/components/i18n/LanguageSwitcher";

export interface ShellItem {
  href: string;
  label: string;
  icon: React.ElementType;
  /** A count shown in a yellow pill, e.g. requests waiting for an answer. */
  badge?: number;
}

export interface ShellGroup {
  /** Small heading above the group. The first group usually has none. */
  label?: string;
  items: ShellItem[];
}

export default function AppShell({
  areaLabel,
  homeHref,
  groups,
  userName,
  profileHref,
  notificationsHref,
  notificationCount = 0,
  banner,
  sidebarNote,
  showHelp = true,
  children,
}: {
  areaLabel: string;
  homeHref: string;
  groups: ShellGroup[];
  userName: string;
  profileHref?: string;
  notificationsHref?: string;
  notificationCount?: number;
  /** Full-width strip under the top bar, e.g. "finish setting up". */
  banner?: React.ReactNode;
  /** Small print under the links. */
  sidebarNote?: React.ReactNode;
  /** The support contact card at the foot of the sidebar. */
  showHelp?: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations("shell");
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Close the drawer when the route changes.
  useEffect(() => setDrawerOpen(false), [pathname]);

  // Close the account menu on an outside click, only while it is open: a
  // listener registered unconditionally fires on the click that opens it.
  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuOpen]);

  // Longest matching href wins, so /owner/fleet/new highlights "My cars".
  const all = groups.flatMap((g) => g.items);
  const active = [...all]
    .sort((a, b) => b.href.length - a.href.length)
    .find((i) => pathname === i.href || pathname.startsWith(i.href + "/"))?.href;

  const initials = userName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const sidebar = (
    <div className="flex h-full flex-col">
      <Link href={homeHref} className="block px-5 pb-5 pt-5 no-underline">
        <Logo size="sm" />
        <p className="mt-1 pl-0.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft">
          {areaLabel}
        </p>
      </Link>

      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label={areaLabel}>
        {groups.map((g, gi) => (
          <div key={g.label ?? gi} className={gi > 0 ? "mt-4" : ""}>
            {g.label && (
              <p className="mb-1 px-3 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft">
                {g.label}
              </p>
            )}
            {g.items.map(({ href, label, icon: Icon, badge }) => {
              const isActive = active === href;
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  className={`mb-0.5 flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] no-underline transition-colors ${
                    isActive
                      ? "bg-brand-wash font-semibold text-brand"
                      : "text-ink hover:bg-bone"
                  }`}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
                  <span className="flex-1">{label}</span>
                  {!!badge && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-ink">
                      {badge > 99 ? "99+" : badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
        {sidebarNote && <div className="mt-4 px-3 text-xs text-ink-soft">{sidebarNote}</div>}
      </nav>

      {showHelp && (
      <div className="p-3">
        <div className="rounded-xl bg-bone p-3">
          <p className="text-sm font-bold text-ink">{t("needHelp")}</p>
          <p className="text-xs text-ink-soft">{t("helpLine")}</p>
        </div>
      </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-bone font-sans">
      {/* Desktop sidebar */}
      <aside className="fixed bottom-[var(--view-as-bar,0px)] left-0 top-0 z-30 hidden w-[240px] border-r border-sand-dark bg-white lg:block">
        {sidebar}
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-ink/40"
            aria-label={t("closeMenu")}
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-[280px] bg-white shadow-xl">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-ink-soft hover:bg-bone"
              aria-label={t("closeMenu")}
            >
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="lg:pl-[240px]">
        <header className="sticky top-0 z-20 border-b border-sand-dark bg-white">
          <div className="flex h-16 items-center justify-between gap-3 px-4 lg:px-8">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="rounded-lg p-1.5 text-ink hover:bg-bone lg:hidden"
                aria-label={t("openMenu")}
              >
                <Menu className="h-5 w-5" />
              </button>
              <Link href={homeHref} className="no-underline lg:hidden" aria-label="ZuriDrive">
                <Logo size="sm" />
              </Link>
              <Link
                href="/"
                className="hidden items-center gap-1.5 text-sm font-medium text-ink-soft no-underline hover:text-brand lg:flex"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden />
                {t("backToSite")}
              </Link>
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden sm:block">
                <LanguageSwitcher />
              </div>
              {notificationsHref && (
                <Link
                  href={notificationsHref}
                  className="relative flex h-9 w-9 items-center justify-center rounded-full text-ink hover:bg-bone"
                  aria-label={
                    notificationCount
                      ? t("notificationsUnread", { count: notificationCount })
                      : t("notifications")
                  }
                >
                  <Bell className="h-5 w-5" />
                  {notificationCount > 0 && (
                    <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-ink">
                      {notificationCount > 9 ? "9+" : notificationCount}
                    </span>
                  )}
                </Link>
              )}

              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-bone"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                    {initials}
                  </span>
                  <span className="hidden max-w-[160px] truncate text-sm font-semibold text-ink sm:block">
                    {userName}
                  </span>
                  <ChevronDown className={`h-4 w-4 text-ink-soft transition-transform ${menuOpen ? "rotate-180" : ""}`} />
                </button>
                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-52 rounded-xl border border-sand-dark bg-white py-1 shadow-[var(--shadow-lg)]"
                  >
                    {profileHref && (
                      <Link
                        role="menuitem"
                        href={profileHref}
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 px-4 py-2 text-sm text-ink no-underline hover:bg-bone"
                      >
                        <User className="h-4 w-4" /> {t("profile")}
                      </Link>
                    )}
                    <Link
                      role="menuitem"
                      href="/"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-ink no-underline hover:bg-bone lg:hidden"
                    >
                      <ArrowLeft className="h-4 w-4" /> {t("backToSite")}
                    </Link>
                    <div className="my-1 h-px bg-sand-dark" />
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => signOut({ callbackUrl: "/" })}
                      className="flex w-full items-center gap-2 px-4 py-2 text-sm text-danger hover:bg-bone"
                    >
                      <LogOut className="h-4 w-4" /> {t("signOut")}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {banner}

        <main className="min-w-0 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
