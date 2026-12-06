"use client";

// =============================================================================
// ZuriDrive — Navigation Bar
// - Shows role-appropriate links based on session
// - Mobile: hamburger menu with slide-in drawer
// - Always visible — position: fixed
// =============================================================================

import { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import LanguageSwitcher from "@/components/i18n/LanguageSwitcher";
import { Link } from "@/i18n/navigation";
import { useSession, signOut } from "next-auth/react";
import { usePathname } from "@/i18n/navigation";
import { Menu, X, ChevronDown, Car, User, LogOut, LayoutDashboard } from "lucide-react";
import { ROUTES } from "@/lib/routes";
import Logo from "@/components/brand/Logo";

export default function Navbar() {
  const t = useTranslations("nav");
  const { data: session, status } = useSession();
  const pathname = usePathname();

  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  // Close menus on route change
  useEffect(() => {
    setIsMobileOpen(false);
    setIsUserMenuOpen(false);
  }, [pathname]);

  // Close user menu on outside click
  useEffect(() => {
    if (!isUserMenuOpen) return;
    const handler = () => setIsUserMenuOpen(false);
    document.addEventListener("click", handler);
    return () => document.removeEventListener("click", handler);
  }, [isUserMenuOpen]);

  return (
    <>
      {/* Always the white bar from the design. The old transparent-over-hero
          variant is gone: the new home page opens on the light page colour. */}
      <nav className="nav nav-solid" style={{ zIndex: "var(--z-sticky)" }}>
        <div className="container flex h-[var(--nav-height)] items-center justify-between gap-6">
          <Link href={ROUTES.home} className="no-underline" aria-label="ZuriDrive">
            <Logo />
          </Link>

          <div className="hide-mobile flex items-center gap-8">
            <NavLink href={ROUTES.cars}>{t("browseCars")}</NavLink>
            <NavLink href={ROUTES.howItWorks}>{t("howItWorks")}</NavLink>
            <NavLink href={ROUTES.becomeAnOwner}>{t("listYourCar")}</NavLink>
            <NavLink href="/help">{t("help")}</NavLink>
          </div>

          <div className="hide-mobile flex items-center gap-3">
            <LanguageSwitcher />
            {status === "loading" ? (
              <div className="skeleton h-11 w-[200px] rounded-full" />
            ) : session ? (
              <div className="relative">
                <button
                  onClick={(e) => { e.stopPropagation(); setIsUserMenuOpen(!isUserMenuOpen); }}
                  aria-expanded={isUserMenuOpen}
                  className="flex h-11 cursor-pointer items-center gap-2 rounded-full border border-sand-darker bg-white pl-1.5 pr-4 text-[15px] font-semibold text-ink transition-colors hover:bg-sand"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-sm font-bold text-white">
                    {(session.user.name ?? "?").trim().charAt(0).toUpperCase()}
                  </span>
                  <span>{session.user.name?.split(" ")[0] ?? t("account")}</span>
                  <ChevronDown
                    size={14}
                    className={`transition-transform ${isUserMenuOpen ? "rotate-180" : "rotate-0"}`}
                  />
                </button>

                {isUserMenuOpen && (
                  <div className="absolute right-0 top-[calc(100%_+_8px)] w-[220px] origin-top-right animate-[scaleIn_0.15s_ease_forwards] overflow-hidden rounded-2xl border border-sand-dark bg-white py-1 shadow-[var(--shadow-lg)]">
                    <DropdownItem
                      href={getDashboardPath(session.user.role)}
                      icon={<LayoutDashboard size={15} />}
                      label={t("myDashboard")}
                    />
                    {session.user.role === "OWNER" && (
                      <DropdownItem
                        href={ROUTES.ownerFleet}
                        icon={<Car size={15} />}
                        label={t("myFleet")}
                      />
                    )}
                    <DropdownItem
                      href={getProfilePath(session.user.role)}
                      icon={<User size={15} />}
                      label={t("profile")}
                    />
                    <div className="my-1 h-px bg-sand-dark" />
                    <button
                      onClick={() => signOut({ callbackUrl: "/" })}
                      className="flex w-full cursor-pointer items-center gap-2.5 border-none bg-none px-4 py-2.5 text-left font-sans text-sm text-danger-error transition-colors hover:bg-danger-bg"
                    >
                      <LogOut size={15} />
                      {t("signOut")}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link href={ROUTES.login} className="btn btn-secondary no-underline">
                  {t("signIn")}
                </Link>
                <Link href={ROUTES.becomeAnOwner} className="btn btn-primary no-underline">
                  {t("listYourCar")}
                </Link>
              </>
            )}
          </div>

          <button
            onClick={() => setIsMobileOpen(!isMobileOpen)}
            aria-label={t("toggleMenu")}
            aria-expanded={isMobileOpen}
            className="hide-desktop cursor-pointer border-none bg-none p-2 text-ink"
          >
            {isMobileOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </nav>

      {isMobileOpen && (
        <div
          className="fixed inset-0 top-[var(--nav-height)] flex animate-[slideUp_0.25s_ease_forwards] flex-col gap-1 overflow-y-auto bg-white px-5 py-6"
          style={{ zIndex: "calc(var(--z-sticky) - 1)" }}
        >
          <MobileNavLink href={ROUTES.cars}>{t("browseCars")}</MobileNavLink>
          <MobileNavLink href={ROUTES.howItWorks}>{t("howItWorks")}</MobileNavLink>
          <MobileNavLink href={ROUTES.becomeAnOwner}>{t("listYourCar")}</MobileNavLink>
          <MobileNavLink href="/help">{t("help")}</MobileNavLink>

          <div className="px-4 py-2">
            <LanguageSwitcher />
          </div>

          <div className="my-3 h-px bg-sand-dark" />

          {session ? (
            <>
              <MobileNavLink href={getDashboardPath(session.user.role)}>
                {t("myDashboard")}
              </MobileNavLink>
              {session.user.role === "OWNER" && (
                <MobileNavLink href={ROUTES.ownerFleet}>{t("myFleet")}</MobileNavLink>
              )}
              <button
                onClick={() => signOut({ callbackUrl: "/" })}
                className="cursor-pointer rounded-2xl border-none bg-none p-4 text-left font-sans text-lg font-semibold text-danger-error"
              >
                {t("signOut")}
              </button>
            </>
          ) : (
            <div className="mt-2 flex flex-col gap-3">
              <Link href={ROUTES.login} className="btn btn-secondary btn-lg">
                {t("signIn")}
              </Link>
              <Link href={ROUTES.becomeAnOwner} className="btn btn-primary btn-lg">
                {t("listYourCar")}
              </Link>
            </div>
          )}
        </div>
      )}
    </>
  );
}

// --------------------------------------------------------------------------
// SUB-COMPONENTS
// --------------------------------------------------------------------------

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const isActive = pathname === href || (href !== "/" && pathname.startsWith(href + "/"));

  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={`text-[15px] font-semibold leading-5 no-underline transition-colors hover:text-brand ${
        isActive ? "text-brand" : "text-ink"
      }`}
    >
      {children}
    </Link>
  );
}

function MobileNavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="block rounded-2xl p-4 font-sans text-lg font-semibold text-ink no-underline transition-colors hover:bg-sand"
    >
      {children}
    </Link>
  );
}

function DropdownItem({
  href, icon, label,
}: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-ink no-underline transition-colors hover:bg-sand"
    >
      <span className="text-ink-soft">{icon}</span>
      {label}
    </Link>
  );
}

// --------------------------------------------------------------------------
// HELPERS
// --------------------------------------------------------------------------

function getDashboardPath(role: string): string {
  switch (role) {
    case "SUPER_ADMIN":
    case "SUB_ADMIN": return "/admin";
    case "OWNER": return "/owner/dashboard";
    default: return "/dashboard";
  }
}

function getProfilePath(role: string): string {
  switch (role) {
    case "OWNER": return "/owner/profile";
    default: return "/dashboard/profile";
  }
}
