/**
 * /change-password — choosing a password after an admin issued a temporary one.
 *
 * Middleware sends an account with mustChangePassword here from every page
 * until it picks its own. Not linked from anywhere.
 */

import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSession } from "@/lib/auth";
import { resolveLandingPath } from "@/lib/auth/landing";
import { prisma } from "@/lib/db";
import AuthShell from "@/components/auth/AuthShell";
import ChangePasswordForm from "@/components/auth/ChangePasswordForm";

export const metadata = { robots: { index: false } };

export default async function ChangePasswordPage({
  params,
}: {
  params: { locale: string };
}) {
  const session = await getSession();
  if (!session?.user?.id) redirect(`/${params.locale}/login`);
  if (!session.user.mustChangePassword) {
    redirect(`/${params.locale}${resolveLandingPath(session.user.role)}`);
  }

  const t = await getTranslations({ locale: params.locale, namespace: "auth" });

  // An account an admin created hasn't accepted the terms, and a new owner
  // carries on to the setup checklist rather than an empty dashboard.
  const account = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { termsAcceptedAt: true, carOwnerProfile: { select: { isOnboardingComplete: true } } },
  });
  const landing =
    account?.carOwnerProfile && !account.carOwnerProfile.isOnboardingComplete ? "/owner/onboarding" : undefined;

  return (
    <AuthShell
      photo="/images/photos/rav4-hills.jpg"
      headline={t("panelTitle")}
      points={[t("panelPoint1"), t("panelPoint2")]}
    >
      <div className="mb-6">
        <h1 className="mb-2 text-[32px] font-bold leading-10 text-ink">{t("choosePasswordTitle")}</h1>
        <p className="text-[15px] text-ink-soft">{t("choosePasswordIntro")}</p>
      </div>
      <ChangePasswordForm
        phone={session.user.phone}
        role={session.user.role}
        landing={landing}
        requireTerms={!account?.termsAcceptedAt}
      />
    </AuthShell>
  );
}
