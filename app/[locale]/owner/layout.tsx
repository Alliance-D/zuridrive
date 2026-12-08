/**
 * /owner — Owner area guard.
 *
 * Route-level access is already enforced in middleware.ts; this re-checks
 * server-side (middleware only reads the JWT, which can lag a role change)
 * and loads the chrome data the shell needs.
 */

import { redirect } from "next/navigation";
import { localePath, loginPath } from "@/lib/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import OwnerLayout from "@/components/owner/OwnerLayout";
import { getPlatformSettings } from "@/lib/platform-settings";

export default async function OwnerAreaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect(await loginPath("/owner/dashboard"));

  // Super admins can view the owner area for support purposes.
  if (session.user.role !== "OWNER" && session.user.role !== "SUPER_ADMIN") {
    redirect(await localePath("/"));
  }

  const [profile, notificationCount, pendingCount, settings] = await Promise.all([
    prisma.carOwnerProfile.findUnique({
      where: { userId: session.user.id },
      select: { isOnboardingComplete: true },
    }),
    prisma.notification.count({
      where: { userId: session.user.id, isRead: false },
    }),
    prisma.booking.count({
      where: {
        status: "AWAITING_OWNER_CONFIRMATION",
        car: { owner: { userId: session.user.id } },
      },
    }),
    getPlatformSettings(),
  ]);

  return (
    <OwnerLayout
      notificationCount={notificationCount}
      pendingCount={pendingCount}
      isOnboardingComplete={profile?.isOnboardingComplete ?? false}
      invitesOn={settings.referralsEnabled}
      agreementsOn={settings.agreementsEnabled}
    >
      {children}
    </OwnerLayout>
  );
}
