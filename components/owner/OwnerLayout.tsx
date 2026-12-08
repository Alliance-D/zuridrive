"use client";

/**
 * OwnerLayout — the owner workspace.
 *
 * The links, grouped as owners think about them: the day-to-day (bookings,
 * cars, money), growing (analytics, reviews, plan) and the account. The shell
 * itself is components/app/AppShell, shared with the admin console.
 *
 * Owners who have not finished onboarding get a persistent banner pointing back
 * to /owner/onboarding rather than being hard-redirected, so they can still
 * look around while they finish setting up.
 */

import { useTranslations } from "next-intl";
import { useSession } from "next-auth/react";
import { Link } from "@/i18n/navigation";
import AppShell, { type ShellGroup } from "@/components/app/AppShell";
import {
  LayoutDashboard,
  Car,
  CalendarDays,
  Wallet,
  BarChart3,
  Star,
  MapPin,
  LifeBuoy,
  User,
  BadgePercent,
  AlertCircle,
  Gift,
  FileSignature,
} from "lucide-react";

interface OwnerLayoutProps {
  children: React.ReactNode;
  notificationCount?: number;
  /** Requests waiting for the owner to accept or decline. */
  pendingCount?: number;
  isOnboardingComplete?: boolean;
  /** Referrals are switched on: show "Invite". */
  invitesOn?: boolean;
  /** Rental agreements switched on by a Super Admin (lib/agreement.ts). */
  agreementsOn?: boolean;
}

export default function OwnerLayout({
  children,
  notificationCount = 0,
  pendingCount = 0,
  isOnboardingComplete = true,
  invitesOn = false,
  agreementsOn = false,
}: OwnerLayoutProps) {
  const t = useTranslations("owner");
  const tAgreement = useTranslations("agreement.owner");
  const { data: session } = useSession();

  const groups: ShellGroup[] = [
    {
      items: [
        { href: "/owner/dashboard", label: t("overview"), icon: LayoutDashboard },
        { href: "/owner/bookings", label: t("bookings"), icon: CalendarDays, badge: pendingCount },
        { href: "/owner/fleet", label: t("navCars"), icon: Car },
        { href: "/owner/earnings", label: t("earnings"), icon: Wallet },
      ],
    },
    {
      label: t("navGroupGrow"),
      items: [
        { href: "/owner/analytics", label: t("analytics"), icon: BarChart3 },
        { href: "/owner/reviews", label: t("reviews"), icon: Star },
        { href: "/owner/subscription", label: t("navPlan"), icon: BadgePercent },
        ...(invitesOn ? [{ href: "/owner/invite", label: t("navInvite"), icon: Gift }] : []),
      ],
    },
    {
      label: t("navGroupAccount"),
      items: [
        { href: "/owner/locations", label: t("navPickup"), icon: MapPin },
        ...(agreementsOn ? [{ href: "/owner/agreement", label: tAgreement("nav"), icon: FileSignature }] : []),
        { href: "/owner/support", label: t("support"), icon: LifeBuoy },
        { href: "/owner/profile", label: t("profile"), icon: User },
      ],
    },
  ];

  return (
    <AppShell
      areaLabel={t("owner")}
      homeHref="/owner/dashboard"
      groups={groups}
      userName={session?.user?.name ?? t("owner")}
      profileHref="/owner/profile"
      notificationsHref="/owner/notifications"
      notificationCount={notificationCount}
      banner={
        !isOnboardingComplete && (
          <div className="flex items-start gap-2 border-b border-warning-tint bg-warning-bg px-4 py-2.5 lg:px-8">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning-strong" aria-hidden />
            <p className="text-sm text-warning-dark">
              {t("onboardingBannerPre")}{" "}
              <Link href="/owner/onboarding" className="font-semibold underline">
                {t("completeOnboarding")}
              </Link>{" "}
              {t("onboardingBannerPost")}
            </p>
          </div>
        )
      }
    >
      {children}
    </AppShell>
  );
}
