/** /dashboard/invite — the renter's invite link and the friends they invited. */

import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { loginPath } from "@/lib/navigation";
import { prisma } from "@/lib/db";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import InviteOverview from "@/components/referrals/InviteOverview";

export async function generateMetadata({ params }: { params: { locale: string } }) {
  const t = await getTranslations({ locale: params.locale, namespace: "referrals" });
  return { title: `${t("title")} — ZuriDrive` };
}

export default async function RenterInvitePage({ params }: { params: { locale: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect(await loginPath("/dashboard/invite"));
  const unreadCount = await prisma.notification.count({ where: { userId: session.user.id, isRead: false } });

  return (
    <DashboardLayout notificationCount={unreadCount}>
      <InviteOverview userId={session.user.id} locale={params.locale} isOwner={false} />
    </DashboardLayout>
  );
}
